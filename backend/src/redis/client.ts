import Redis from 'ioredis';
import { env } from '../config/env';

export function createRedisClient(name = 'default'): Redis {
  const client = new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 200, 3000);
    },
  });

  client.on('error', (err) => {
    console.error(`[Redis:${name}] Error:`, err.message);
  });

  return client;
}

export const redis = createRedisClient('rate-limiter');
