import { pool } from '../db/pool';
import { bulkIndexEmails } from '../services/elasticsearch';
import { EmailRecord } from '../types';
import { emailQueue, enqueueEmailJob } from './emailQueue';

/**
 * One-time startup reconciler (NOT a cron job).
 * Ensures any pending emails in PostgreSQL have corresponding BullMQ delayed jobs
 * after an unexpected crash or partial restart, preserving idempotency via jobId.
 */
export async function reconcilePendingJobsOnStartup(): Promise<void> {
  // Recover any rows stuck in 'processing' if the previous worker crashed mid-send
  await pool.query(
    `UPDATE emails
     SET status = 'scheduled', updated_at = NOW()
     WHERE status = 'processing'`
  );

  const pendingRes = await pool.query<EmailRecord>(
    `SELECT * FROM emails
     WHERE status IN ('scheduled', 'rate_limited')
     ORDER BY scheduled_at ASC`
  );

  let recoveredCount = 0;
  for (const email of pendingRes.rows) {
    const existingJob = await emailQueue.getJob(email.id);
    if (!existingJob) {
      await enqueueEmailJob(
        {
          emailId: email.id,
          userId: email.user_id,
          senderId: email.sender_id,
          delayBetweenEmailsMs: email.delay_between_emails_ms,
          hourlyLimit: email.hourly_limit,
        },
        new Date(email.scheduled_at)
      );
      recoveredCount++;
    }
  }

  if (recoveredCount > 0) {
    console.log(`[Recovery] Re-queued ${recoveredCount} pending emails into BullMQ`);
  }

  // Sync recent emails into Elasticsearch on startup in case ES started after DB
  const recentRes = await pool.query<EmailRecord>(
    `SELECT * FROM emails ORDER BY created_at DESC LIMIT 500`
  );
  if (recentRes.rows.length > 0) {
    await bulkIndexEmails(recentRes.rows);
  }
}
