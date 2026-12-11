import { DelayedError, Job, Worker } from 'bullmq';
import { createRedisClient, redis } from '../redis/client';
import { env } from '../config/env';
import { pool } from '../db/pool';
import { reserveEmailSlot } from '../redis/rateLimiter';
import { sendEmailViaEthereal } from '../services/ethereal';
import { notifySlackRateLimitHit } from '../services/slack';
import { indexEmailDocument } from '../services/elasticsearch';
import { EmailJobPayload, EmailRecord, Sender } from '../types';
import { EMAIL_QUEUE_NAME } from './emailQueue';

export function createEmailWorker(): Worker<EmailJobPayload> {
  const workerConnection = createRedisClient('bullmq-worker');

  const worker = new Worker<EmailJobPayload>(
    EMAIL_QUEUE_NAME,
    async (job: Job<EmailJobPayload>, token?: string) => {
      const { emailId, userId, senderId, delayBetweenEmailsMs, hourlyLimit } = job.data;

      const emailRes = await pool.query<EmailRecord>(
        `SELECT * FROM emails WHERE id = $1`,
        [emailId]
      );
      const email = emailRes.rows[0];

      if (!email) {
        return { skipped: 'not_found' };
      }

      // Strict idempotency: never re-send an already sent email
      if (email.status === 'sent') {
        return { skipped: 'already_sent' };
      }

      const effectiveMinDelay = Math.max(
        env.minDelayBetweenEmailsMs,
        delayBetweenEmailsMs || 0
      );
      const effectiveSenderLimit = Math.max(
        1,
        hourlyLimit || env.maxEmailsPerHourPerSender
      );

      const reservation = await reserveEmailSlot(redis, {
        senderId,
        nowMs: Date.now(),
        senderHourlyLimit: effectiveSenderLimit,
        globalHourlyLimit: env.maxEmailsPerHourGlobal,
        minDelayMs: effectiveMinDelay,
        reservedHour: job.data.reservedHour,
        reservedSlotMs: job.data.reservedSlotMs,
      });

      if (reservation.action === 'RATE_LIMITED' || reservation.action === 'THROTTLE_DELAY') {
        const nextDate = new Date(reservation.targetMs);

        if (reservation.rateLimitHit) {
          await notifySlackRateLimitHit({
            userId,
            senderEmail: email.sender_email,
            hourlyLimit: effectiveSenderLimit,
            currentCount: reservation.currentHourCount,
            nextAvailableAt: nextDate,
            subject: email.subject,
          });
        }

        await job.updateData({
          ...job.data,
          reservedHour: reservation.reservedHour,
          reservedSlotMs: reservation.reservedSlotMs,
        });

        const updatedRes = await pool.query<EmailRecord>(
          `UPDATE emails
           SET status = CASE WHEN $2 = 'RATE_LIMITED' THEN 'rate_limited' ELSE status END,
               scheduled_at = $3,
               rate_limit_rescheduled_count = CASE
                 WHEN $2 = 'RATE_LIMITED' THEN rate_limit_rescheduled_count + 1
                 ELSE rate_limit_rescheduled_count
               END,
               updated_at = NOW()
           WHERE id = $1 AND status <> 'sent'
           RETURNING *`,
          [emailId, reservation.action, nextDate]
        );

        if (updatedRes.rows[0]) {
          await indexEmailDocument(updatedRes.rows[0]);
        }

        await job.moveToDelayed(reservation.targetMs, token);
        throw new DelayedError();
      }

      // Atomically claim the row before SMTP send
      const claimRes = await pool.query<EmailRecord>(
        `UPDATE emails
         SET status = 'processing', updated_at = NOW()
         WHERE id = $1 AND status IN ('scheduled', 'rate_limited', 'processing')
         RETURNING *`,
        [emailId]
      );
      if (!claimRes.rows[0]) {
        return { skipped: 'already_claimed_or_sent' };
      }

      const senderRes = await pool.query<Sender>(
        `SELECT * FROM senders WHERE id = $1`,
        [senderId]
      );
      const sender = senderRes.rows[0];
      if (!sender) {
        await pool.query(
          `UPDATE emails SET status = 'failed', error_message = $2, updated_at = NOW() WHERE id = $1`,
          [emailId, 'Sender account not found']
        );
        throw new Error(`Sender ${senderId} not found`);
      }

      try {
        const result = await sendEmailViaEthereal({
          sender,
          to: email.recipient_email,
          subject: email.subject,
          html: email.body_html,
          text: email.body_text,
          attachments: email.attachments_json || [],
        });

        const sentRes = await pool.query<EmailRecord>(
          `UPDATE emails
           SET status = 'sent',
               sent_at = NOW(),
               message_id = $2,
               ethereal_preview_url = $3,
               error_message = NULL,
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [emailId, result.messageId, result.previewUrl]
        );

        if (sentRes.rows[0]) {
          await indexEmailDocument(sentRes.rows[0]);
        }

        return {
          status: 'sent',
          messageId: result.messageId,
          previewUrl: result.previewUrl,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'SMTP send failed';
        const maxAttempts = job.opts.attempts || 1;
        const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;

        if (isFinalAttempt) {
          const failedRes = await pool.query<EmailRecord>(
            `UPDATE emails
             SET status = 'failed', error_message = $2, updated_at = NOW()
             WHERE id = $1 AND status <> 'sent'
             RETURNING *`,
            [emailId, message]
          );
          if (failedRes.rows[0]) {
            await indexEmailDocument(failedRes.rows[0]);
          }
        }
        throw err;
      }
    },
    {
      connection: workerConnection,
      concurrency: env.workerConcurrency,
    }
  );

  worker.on('completed', (job, result) => {
    console.log(`[Worker] Job ${job.id} completed:`, JSON.stringify(result));
  });

  worker.on('failed', (job, err) => {
    if (err instanceof DelayedError) return;
    console.error(`[Worker] Job ${job?.id} failed:`, err.message);
  });

  worker.on('error', (err) => {
    console.error('[Worker] Error:', err.message);
  });

  return worker;
}
