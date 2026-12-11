import { pool } from '../db/pool';
import { SlackConnection } from '../types';

export async function getSlackConnectionForUser(
  userId: string
): Promise<SlackConnection | null> {
  const res = await pool.query<SlackConnection>(
    `SELECT * FROM slack_connections WHERE user_id = $1`,
    [userId]
  );
  return res.rows[0] || null;
}

export async function upsertSlackConnection(params: {
  userId: string;
  teamId: string | null;
  teamName: string | null;
  channelId: string | null;
  channelName: string | null;
  accessToken: string | null;
  webhookUrl: string | null;
}): Promise<SlackConnection> {
  const res = await pool.query<SlackConnection>(
    `INSERT INTO slack_connections (
       user_id, team_id, team_name, channel_id, channel_name, access_token, webhook_url
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id) DO UPDATE SET
       team_id = EXCLUDED.team_id,
       team_name = EXCLUDED.team_name,
       channel_id = EXCLUDED.channel_id,
       channel_name = EXCLUDED.channel_name,
       access_token = EXCLUDED.access_token,
       webhook_url = EXCLUDED.webhook_url,
       updated_at = NOW()
     RETURNING *`,
    [
      params.userId,
      params.teamId,
      params.teamName,
      params.channelId,
      params.channelName,
      params.accessToken,
      params.webhookUrl,
    ]
  );
  return res.rows[0];
}

export async function deleteSlackConnectionForUser(userId: string): Promise<void> {
  await pool.query(`DELETE FROM slack_connections WHERE user_id = $1`, [userId]);
}

export interface RateLimitSlackAlertParams {
  userId: string;
  senderEmail: string;
  hourlyLimit: number;
  currentCount: number;
  nextAvailableAt: Date;
  subject: string;
}

/**
 * Sends a live Slack message when a sender hits their hourly limit.
 * Fails gracefully (never throws) when Slack is not connected or offline.
 */
export async function notifySlackRateLimitHit(
  params: RateLimitSlackAlertParams
): Promise<boolean> {
  try {
    const conn = await getSlackConnectionForUser(params.userId);
    if (!conn || (!conn.webhook_url && !(conn.access_token && conn.channel_id))) {
      return false;
    }

    const formattedNext = params.nextAvailableAt.toUTCString();
    const text = `⚠️ *Rate Limit Reached* for sender *${params.senderEmail}* (${params.currentCount}/${params.hourlyLimit} emails/hr). Remaining emails rescheduled starting *${formattedNext}*.`;

    const blocks = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: '⚠️ ReachInbox Hourly Rate Limit Reached',
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Sender:*\n${params.senderEmail}` },
          {
            type: 'mrkdwn',
            text: `*Hourly Usage:*\n${params.currentCount} / ${params.hourlyLimit} emails`,
          },
          { type: 'mrkdwn', text: `*Campaign Subject:*\n${params.subject}` },
          { type: 'mrkdwn', text: `*Next Window:*\n${formattedNext}` },
        ],
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: 'Overflow emails have been automatically rescheduled to the next available hour window (no emails dropped).',
          },
        ],
      },
    ];

    if (conn.webhook_url) {
      const resp = await fetch(conn.webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, blocks }),
      });
      if (!resp.ok) {
        console.error('[Slack] Webhook post failed:', resp.status, await resp.text());
        return false;
      }
      console.log(`[Slack] Sent live rate-limit alert via webhook for ${params.senderEmail}`);
      return true;
    }

    if (conn.access_token && conn.channel_id) {
      const resp = await fetch('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Authorization: `Bearer ${conn.access_token}`,
        },
        body: JSON.stringify({
          channel: conn.channel_id,
          text,
          blocks,
        }),
      });
      const json = (await resp.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        console.error('[Slack] chat.postMessage failed:', json.error);
        return false;
      }
      console.log(`[Slack] Sent live rate-limit alert to ${conn.channel_name} for ${params.senderEmail}`);
      return true;
    }

    return false;
  } catch (err) {
    console.error('[Slack] Unexpected error sending rate-limit alert:', err);
    return false;
  }
}
