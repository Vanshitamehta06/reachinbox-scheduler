import { Client } from '@elastic/elasticsearch';
import { env } from '../config/env';
import { EmailRecord } from '../types';

export const esClient = env.elasticsearchUrl
  ? new Client({
      node: env.elasticsearchUrl,
    })
  : null;

let indexInitialized = false;

export async function ensureEmailIndex(): Promise<boolean> {
  if (!esClient) return false;
  if (indexInitialized) return true;
  try {
    const exists = await esClient.indices.exists({ index: env.elasticsearchIndex });
    if (!exists) {
      await esClient.indices.create({
        index: env.elasticsearchIndex,
        mappings: {
          properties: {
            id: { type: 'keyword' },
            campaignId: { type: 'keyword' },
            userId: { type: 'keyword' },
            senderId: { type: 'keyword' },
            senderEmail: { type: 'text', fields: { keyword: { type: 'keyword' } } },
            senderName: { type: 'text' },
            recipientEmail: { type: 'text', fields: { keyword: { type: 'keyword' } } },
            recipientName: { type: 'text' },
            subject: { type: 'text' },
            bodyText: { type: 'text' },
            status: { type: 'keyword' },
            scheduledAt: { type: 'date' },
            sentAt: { type: 'date' },
            createdAt: { type: 'date' },
          },
        },
      });
    }
    indexInitialized = true;
    return true;
  } catch (err) {
    console.warn(
      '[Elasticsearch] Index initialization skipped (service may be unavailable):',
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

export async function checkElasticsearchHealth(): Promise<boolean> {
  if (!esClient) return false;
  try {
    await esClient.ping();
    return true;
  } catch {
    return false;
  }
}

export async function indexEmailDocument(email: EmailRecord): Promise<void> {
  if (!esClient) return;
  try {
    const ready = await ensureEmailIndex();
    if (!ready) return;

    await esClient.index({
      index: env.elasticsearchIndex,
      id: email.id,
      document: {
        id: email.id,
        campaignId: email.campaign_id,
        userId: email.user_id,
        senderId: email.sender_id,
        senderEmail: email.sender_email,
        senderName: email.sender_name,
        recipientEmail: email.recipient_email,
        recipientName: email.recipient_name || '',
        subject: email.subject,
        bodyText: email.body_text,
        status: email.status,
        scheduledAt: email.scheduled_at,
        sentAt: email.sent_at,
        createdAt: email.created_at,
      },
    });
  } catch (err) {
    console.warn(
      `[Elasticsearch] Failed to index email ${email.id}:`,
      err instanceof Error ? err.message : err
    );
  }
}

export async function bulkIndexEmails(emails: EmailRecord[]): Promise<void> {
  if (!esClient || emails.length === 0) return;
  try {
    const ready = await ensureEmailIndex();
    if (!ready) return;

    const operations = emails.flatMap((email) => [
      { index: { _index: env.elasticsearchIndex, _id: email.id } },
      {
        id: email.id,
        campaignId: email.campaign_id,
        userId: email.user_id,
        senderId: email.sender_id,
        senderEmail: email.sender_email,
        senderName: email.sender_name,
        recipientEmail: email.recipient_email,
        recipientName: email.recipient_name || '',
        subject: email.subject,
        bodyText: email.body_text,
        status: email.status,
        scheduledAt: email.scheduled_at,
        sentAt: email.sent_at,
        createdAt: email.created_at,
      },
    ]);

    await esClient.bulk({ operations, refresh: true });
  } catch (err) {
    console.warn(
      '[Elasticsearch] Bulk index failed:',
      err instanceof Error ? err.message : err
    );
  }
}

export async function searchEmailIds(params: {
  userId: string;
  query: string;
  statuses: string[];
  senderId?: string;
}): Promise<string[] | null> {
  if (!esClient) return null;
  try {
    const ready = await ensureEmailIndex();
    if (!ready) return null;

    const filterClauses: Array<Record<string, unknown>> = [
      { term: { userId: params.userId } },
      { terms: { status: params.statuses } },
    ];
    if (params.senderId) {
      filterClauses.push({ term: { senderId: params.senderId } });
    }

    const result = await esClient.search<{ id: string }>({
      index: env.elasticsearchIndex,
      size: 200,
      query: {
        bool: {
          must: [
            {
              multi_match: {
                query: params.query,
                fields: ['subject^3', 'recipientEmail^2', 'recipientName^2', 'senderEmail', 'bodyText'],
                type: 'best_fields',
                fuzziness: 'AUTO',
              },
            },
          ],
          filter: filterClauses,
        },
      },
    });

    return result.hits.hits.map((h) => h._id!).filter(Boolean);
  } catch (err) {
    console.warn(
      '[Elasticsearch] Search fallback to PostgreSQL:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}
