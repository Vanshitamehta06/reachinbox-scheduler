import { env } from './config/env';
import { runMigrations } from './db/migrate';
import { pool } from './db/pool';
import { redis } from './redis/client';
import { createEmailWorker } from './queue/emailWorker';

async function startStandaloneWorker() {
  await runMigrations();
  const worker = createEmailWorker();
  console.log(
    `[StandaloneWorker] Running with concurrency=${env.workerConcurrency}, minDelayMs=${env.minDelayBetweenEmailsMs}`
  );

  const shutdown = async (signal: string) => {
    console.log(`[StandaloneWorker] Received ${signal}, shutting down...`);
    await worker.close();
    await redis.quit();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startStandaloneWorker().catch((err) => {
  console.error('[StandaloneWorker] Fatal error:', err);
  process.exit(1);
});
