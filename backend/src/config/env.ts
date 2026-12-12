import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function parseIntEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const backendUrl =
  process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:4000';

export const env = {
  port: parseIntEnv('PORT', 4000),
  nodeEnv,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  backendUrl,
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-jwt-secret-change-in-production',

  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://reachinbox:reachinbox_pass@localhost:5432/reachinbox',

  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',

  elasticsearchUrl:
    process.env.ELASTICSEARCH_URL !== undefined
      ? process.env.ELASTICSEARCH_URL
      : nodeEnv === 'development'
        ? 'http://localhost:9200'
        : '',
  elasticsearchIndex: process.env.ELASTICSEARCH_INDEX || 'emails',

  workerConcurrency: Math.max(1, parseIntEnv('WORKER_CONCURRENCY', 5)),
  minDelayBetweenEmailsMs: Math.max(0, parseIntEnv('MIN_DELAY_BETWEEN_EMAILS_MS', 2000)),
  maxEmailsPerHourPerSender: Math.max(1, parseIntEnv('MAX_EMAILS_PER_HOUR_PER_SENDER', 50)),
  maxEmailsPerHourGlobal: Math.max(0, parseIntEnv('MAX_EMAILS_PER_HOUR_GLOBAL', 0)),

  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri:
    process.env.GOOGLE_REDIRECT_URI || `${backendUrl}/api/auth/google/callback`,

  slackClientId: process.env.SLACK_CLIENT_ID || '',
  slackClientSecret: process.env.SLACK_CLIENT_SECRET || '',
  slackRedirectUri:
    process.env.SLACK_REDIRECT_URI || `${backendUrl}/api/slack/callback`,

  etherealAccountsJson: process.env.ETHEREAL_ACCOUNTS_JSON || '',
  etherealAutoProvision: process.env.ETHEREAL_AUTO_PROVISION !== 'false',
};
