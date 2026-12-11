import { env } from './config/env';
import { runMigrations } from './db/migrate';
import { pool } from './db/pool';
import { redis } from './redis/client';
import { createApp } from './app';
import { createEmailWorker } from './queue/emailWorker';
import { emailQueue, queueConnection } from './queue/emailQueue';
import { reconcilePendingJobsOnStartup } from './queue/recovery';
import { ensureEmailIndex } from './services/elasticsearch';

async function bootstrap() {
  await runMigrations();
  console.log('[Startup] PostgreSQL migrations verified');

  await ensureEmailIndex();
  await reconcilePendingJobsOnStartup();

  const worker = createEmailWorker();
  console.log(
    `[Startup] BullMQ worker started (concurrency=${env.workerConcurrency}, minDelayMs=${env.minDelayBetweenEmailsMs}, defaultHourlyLimit=${env.maxEmailsPerHourPerSender})`
  );

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[Startup] API server listening on http://localhost:${env.port}`);
    console.log(`[Startup] BullMQ Dashboard available at http://localhost:${env.port}/admin/queues`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[Shutdown] Received ${signal}, closing gracefully...`);
    server.close();
    await worker.close();
    await emailQueue.close();
    await queueConnection.quit();
    await redis.quit();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Startup] Fatal error:', err);
  process.exit(1);
});
