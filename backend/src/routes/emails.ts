import { Router, Response } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool';
import { env } from '../config/env';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { enqueueEmailJob } from '../queue/emailQueue';
import { bulkIndexEmails, searchEmailIds } from '../services/elasticsearch';
import { EmailAttachment, EmailRecord, Sender } from '../types';

const router = Router();
router.use(requireAuth);

const attachmentSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(120),
  size: z.number().nonnegative(),
  contentBase64: z.string().optional(),
});

const scheduleEmailSchema = z.object({
  senderId: z.string().uuid(),
  recipients: z
    .array(
      z.object({
        email: z.string().email(),
        name: z.string().optional(),
      })
    )
    .min(1)
    .max(5000),
  subject: z.string().min(1).max(500),
  bodyHtml: z.string().min(1),
  bodyText: z.string().optional(),
  startTime: z.string().datetime().optional(),
  delayBetweenEmailsSeconds: z.number().min(0).max(3600).optional(),
  hourlyLimit: z.number().int().min(1).max(100000).optional(),
  attachments: z.array(attachmentSchema).max(5).optional(),
});

function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

router.post('/schedule', async (req: AuthenticatedRequest, res: Response) => {
  const client = await pool.connect();
  try {
    const parsed = scheduleEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid schedule request', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const userId = req.user!.id;

    const senderRes = await client.query<Sender>(
      `SELECT * FROM senders WHERE id = $1 AND user_id = $2`,
      [data.senderId, userId]
    );
    const sender = senderRes.rows[0];
    if (!sender) {
      res.status(404).json({ error: 'Selected sender account not found' });
      return;
    }

    const startTime = data.startTime ? new Date(data.startTime) : new Date();
    const delayMs =
      data.delayBetweenEmailsSeconds !== undefined
        ? Math.round(data.delayBetweenEmailsSeconds * 1000)
        : env.minDelayBetweenEmailsMs;
    const hourlyLimit = data.hourlyLimit ?? env.maxEmailsPerHourPerSender;
    const bodyText = data.bodyText?.trim() || stripHtml(data.bodyHtml);
    const attachments: EmailAttachment[] = data.attachments || [];

    // Deduplicate recipients within same batch while preserving order
    const seen = new Set<string>();
    const uniqueRecipients = data.recipients.filter((r) => {
      const normalized = r.email.trim().toLowerCase();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });

    await client.query('BEGIN');

    const campaignRes = await client.query<{ id: string }>(
      `INSERT INTO email_campaigns (
         user_id, sender_id, subject, body_html, body_text,
         start_time, delay_between_emails_ms, hourly_limit,
         total_recipients, attachments_json
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       RETURNING id`,
      [
        userId,
        sender.id,
        data.subject,
        data.bodyHtml,
        bodyText,
        startTime,
        delayMs,
        hourlyLimit,
        uniqueRecipients.length,
        JSON.stringify(attachments),
      ]
    );
    const campaignId = campaignRes.rows[0].id;

    const createdEmails: EmailRecord[] = [];
    for (let i = 0; i < uniqueRecipients.length; i++) {
      const recipient = uniqueRecipients[i];
      const scheduledAt = new Date(startTime.getTime() + i * delayMs);

      const emailRes = await client.query<EmailRecord>(
        `INSERT INTO emails (
           campaign_id, user_id, sender_id, sender_email, sender_name,
           recipient_email, recipient_name, subject, body_html, body_text,
           attachments_json, status, scheduled_at, delay_between_emails_ms, hourly_limit
         )
         VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           $11::jsonb, 'scheduled', $12, $13, $14
         )
         RETURNING *`,
        [
          campaignId,
          userId,
          sender.id,
          sender.email,
          sender.name,
          recipient.email.trim().toLowerCase(),
          recipient.name || null,
          data.subject,
          data.bodyHtml,
          bodyText,
          JSON.stringify(attachments),
          scheduledAt,
          delayMs,
          hourlyLimit,
        ]
      );
      createdEmails.push(emailRes.rows[0]);
    }

    await client.query('COMMIT');

    // Enqueue BullMQ delayed jobs after DB commit so workers never race uncommitted rows
    for (const email of createdEmails) {
      await enqueueEmailJob(
        {
          emailId: email.id,
          userId,
          senderId: sender.id,
          delayBetweenEmailsMs: delayMs,
          hourlyLimit,
        },
        new Date(email.scheduled_at)
      );
    }

    await bulkIndexEmails(createdEmails);

    res.status(201).json({
      campaignId,
      scheduledCount: createdEmails.length,
      startTime: startTime.toISOString(),
      emails: createdEmails.map((e) => ({
        id: e.id,
        recipientEmail: e.recipient_email,
        subject: e.subject,
        status: e.status,
        scheduledAt: e.scheduled_at,
      })),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('[Emails] Schedule error:', err);
    res.status(500).json({ error: 'Failed to schedule emails' });
  } finally {
    client.release();
  }
});

router.get('/counts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await pool.query<{
      scheduled_count: string;
      sent_count: string;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('scheduled', 'processing', 'rate_limited')) AS scheduled_count,
         COUNT(*) FILTER (WHERE status IN ('sent', 'failed')) AS sent_count
       FROM emails
       WHERE user_id = $1`,
      [userId]
    );

    const row = result.rows[0];
    res.json({
      scheduled: Number(row?.scheduled_count || 0),
      sent: Number(row?.sent_count || 0),
    });
  } catch (err) {
    console.error('[Emails] Counts error:', err);
    res.status(500).json({ error: 'Failed to load email counts' });
  }
});

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const tab = req.query.tab === 'sent' ? 'sent' : 'scheduled';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const senderId = typeof req.query.senderId === 'string' && req.query.senderId ? req.query.senderId : undefined;
    const statusFilter = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
    const offset = (page - 1) * limit;

    const allowedStatuses =
      tab === 'scheduled'
        ? ['scheduled', 'processing', 'rate_limited']
        : ['sent', 'failed'];

    const activeStatuses =
      statusFilter && allowedStatuses.includes(statusFilter)
        ? [statusFilter]
        : allowedStatuses;

    let searchSource: 'elasticsearch' | 'postgres' | 'none' = 'none';
    const conditions: string[] = ['user_id = $1', 'status = ANY($2::text[])'];
    const values: unknown[] = [userId, activeStatuses];

    if (senderId) {
      values.push(senderId);
      conditions.push(`sender_id = $${values.length}`);
    }

    if (q) {
      const esIds = await searchEmailIds({
        userId,
        query: q,
        statuses: activeStatuses,
        senderId,
      });

      if (esIds !== null) {
        searchSource = 'elasticsearch';
        if (esIds.length === 0) {
          res.json({
            emails: [],
            total: 0,
            page,
            limit,
            searchSource,
          });
          return;
        }
        values.push(esIds);
        conditions.push(`id = ANY($${values.length}::uuid[])`);
      } else {
        searchSource = 'postgres';
        values.push(`%${q}%`);
        const idx = values.length;
        conditions.push(
          `(subject ILIKE $${idx} OR recipient_email ILIKE $${idx} OR COALESCE(recipient_name, '') ILIKE $${idx} OR sender_email ILIKE $${idx} OR body_text ILIKE $${idx})`
        );
      }
    }

    const whereClause = conditions.join(' AND ');
    const orderBy =
      tab === 'scheduled'
        ? 'scheduled_at ASC, created_at ASC'
        : 'COALESCE(sent_at, updated_at) DESC';

    const countRes = await pool.query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM emails WHERE ${whereClause}`,
      values
    );

    const listValues = [...values, limit, offset];
    const rowsRes = await pool.query<EmailRecord>(
      `SELECT id, campaign_id, user_id, sender_id, sender_email, sender_name,
              recipient_email, recipient_name, subject, body_html, body_text,
              status, scheduled_at, sent_at, delay_between_emails_ms, hourly_limit,
              is_starred, ethereal_preview_url, message_id, error_message,
              rate_limit_rescheduled_count, created_at, updated_at
       FROM emails
       WHERE ${whereClause}
       ORDER BY ${orderBy}
       LIMIT $${listValues.length - 1} OFFSET $${listValues.length}`,
      listValues
    );

    res.json({
      emails: rowsRes.rows,
      total: Number(countRes.rows[0]?.total || 0),
      page,
      limit,
      searchSource,
    });
  } catch (err) {
    console.error('[Emails] List error:', err);
    res.status(500).json({ error: 'Failed to load emails' });
  }
});

router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await pool.query<EmailRecord>(
      `SELECT * FROM emails WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user!.id]
    );
    const email = result.rows[0];
    if (!email) {
      res.status(404).json({ error: 'Email not found' });
      return;
    }
    res.json({ email });
  } catch (err) {
    console.error('[Emails] Detail error:', err);
    res.status(500).json({ error: 'Failed to load email detail' });
  }
});

router.patch('/:id/star', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await pool.query<EmailRecord>(
      `UPDATE emails
       SET is_starred = NOT is_starred, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id, is_starred`,
      [req.params.id, req.user!.id]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Email not found' });
      return;
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('[Emails] Star error:', err);
    res.status(500).json({ error: 'Failed to update star status' });
  }
});

export default router;
