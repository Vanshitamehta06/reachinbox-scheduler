import nodemailer, { Transporter } from 'nodemailer';
import { pool } from '../db/pool';
import { env } from '../config/env';
import { EmailAttachment, Sender } from '../types';

const transporterCache = new Map<string, Transporter>();

interface ConfiguredEtherealAccount {
  name: string;
  email: string;
  user: string;
  pass: string;
  host?: string;
  port?: number;
}

export async function listUserSenders(userId: string): Promise<Sender[]> {
  const result = await pool.query<Sender>(
    `SELECT id, user_id, name, email, smtp_host, smtp_port, smtp_user, smtp_pass, is_default, created_at
     FROM senders WHERE user_id = $1
     ORDER BY is_default DESC, created_at ASC`,
    [userId]
  );
  return result.rows;
}

export async function ensureDefaultSendersForUser(
  userId: string,
  userName: string
): Promise<Sender[]> {
  const existing = await listUserSenders(userId);
  if (existing.length > 0) return existing;

  // 1. Try pre-configured Ethereal accounts from env
  if (env.etherealAccountsJson) {
    try {
      const accounts = JSON.parse(env.etherealAccountsJson) as ConfiguredEtherealAccount[];
      for (let i = 0; i < accounts.length; i++) {
        const acc = accounts[i];
        await pool.query(
          `INSERT INTO senders (user_id, name, email, smtp_host, smtp_port, smtp_user, smtp_pass, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (user_id, email) DO NOTHING`,
          [
            userId,
            acc.name || userName,
            acc.email,
            acc.host || 'smtp.ethereal.email',
            acc.port || 587,
            acc.user,
            acc.pass,
            i === 0,
          ]
        );
      }
      return listUserSenders(userId);
    } catch (err) {
      console.error('[Ethereal] Invalid ETHEREAL_ACCOUNTS_JSON:', err);
    }
  }

  // 2. Auto-provision two Ethereal test accounts so multi-sender works immediately
  if (env.etherealAutoProvision) {
    const labels = [userName || 'Primary Sender', `${userName || 'Outreach'} (Alias 2)`];
    for (let i = 0; i < labels.length; i++) {
      try {
        const testAccount = await nodemailer.createTestAccount();
        await pool.query(
          `INSERT INTO senders (user_id, name, email, smtp_host, smtp_port, smtp_user, smtp_pass, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (user_id, email) DO NOTHING`,
          [
            userId,
            labels[i],
            testAccount.user,
            testAccount.smtp.host,
            testAccount.smtp.port,
            testAccount.user,
            testAccount.pass,
            i === 0,
          ]
        );
      } catch (err) {
        console.warn(`[Ethereal] Could not auto-provision Ethereal account #${i + 1}:`, err);
      }
    }
  }

  return listUserSenders(userId);
}

export async function createSenderForUser(params: {
  userId: string;
  name: string;
  email?: string;
  smtpUser?: string;
  smtpPass?: string;
  smtpHost?: string;
  smtpPort?: number;
}): Promise<Sender> {
  let email = params.email;
  let smtpUser = params.smtpUser;
  let smtpPass = params.smtpPass;
  let smtpHost = params.smtpHost || 'smtp.ethereal.email';
  let smtpPort = params.smtpPort || 587;

  if (!smtpUser || !smtpPass) {
    const testAccount = await nodemailer.createTestAccount();
    email = email || testAccount.user;
    smtpUser = testAccount.user;
    smtpPass = testAccount.pass;
    smtpHost = testAccount.smtp.host;
    smtpPort = testAccount.smtp.port;
  }

  const existing = await listUserSenders(params.userId);
  const result = await pool.query<Sender>(
    `INSERT INTO senders (user_id, name, email, smtp_host, smtp_port, smtp_user, smtp_pass, is_default)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, user_id, name, email, smtp_host, smtp_port, smtp_user, smtp_pass, is_default, created_at`,
    [
      params.userId,
      params.name,
      email || smtpUser,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPass,
      existing.length === 0,
    ]
  );

  return result.rows[0];
}

export function getTransporterForSender(sender: Sender): Transporter {
  const cached = transporterCache.get(sender.id);
  if (cached) return cached;

  const transporter = nodemailer.createTransport({
    host: sender.smtp_host,
    port: sender.smtp_port,
    secure: sender.smtp_port === 465,
    pool: true,
    maxConnections: 5,
    auth: {
      user: sender.smtp_user,
      pass: sender.smtp_pass,
    },
  });

  transporterCache.set(sender.id, transporter);
  return transporter;
}

export async function sendEmailViaEthereal(params: {
  sender: Sender;
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
}): Promise<{ messageId: string; previewUrl: string | null }> {
  const transporter = getTransporterForSender(params.sender);

  const mailAttachments = (params.attachments || [])
    .filter((a) => Boolean(a.contentBase64))
    .map((a) => ({
      filename: a.filename,
      content: Buffer.from(a.contentBase64!, 'base64'),
      contentType: a.contentType,
    }));

  const info = await transporter.sendMail({
    from: `"${params.sender.name}" <${params.sender.email}>`,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
    attachments: mailAttachments,
  });

  const previewUrl = nodemailer.getTestMessageUrl(info) || null;
  return {
    messageId: info.messageId,
    previewUrl,
  };
}
