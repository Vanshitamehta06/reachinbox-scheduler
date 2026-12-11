import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { redis } from '../redis/client';
import { checkElasticsearchHealth } from '../services/elasticsearch';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  const checks = {
    postgres: false,
    redis: false,
    elasticsearch: false,
  };

  try {
    await pool.query('SELECT 1');
    checks.postgres = true;
  } catch {
    checks.postgres = false;
  }

  try {
    const pong = await redis.ping();
    checks.redis = pong === 'PONG';
  } catch {
    checks.redis = false;
  }

  checks.elasticsearch = await checkElasticsearchHealth();

  const healthy = checks.postgres && checks.redis;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    checks,
    timestamp: new Date().toISOString(),
  });
});

export default router;
