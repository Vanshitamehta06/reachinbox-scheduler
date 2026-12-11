import test from 'node:test';
import assert from 'node:assert/strict';
import Redis from 'ioredis';
import dotenv from 'dotenv';
import path from 'path';
import { reserveEmailSlot } from '../src/redis/rateLimiter';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

test('Redis rateLimiter enforces minDelayMs, hourlyLimit, and next-hour overflow without dropping jobs', async (t) => {
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 1000,
    lazyConnect: true,
  });
  client.on('error', () => {
    // Expected when Redis is not running locally
  });

  try {
    await client.connect();
    await client.ping();
  } catch {
    t.skip('Redis is not running on localhost:6379; start Docker services to run live Lua rate-limiter test');
    client.disconnect();
    return;
  }

  const testSenderId = `test-sender-${Date.now()}`;
  const baseHourMs = Math.floor(Date.now() / 3600000) * 3600000 + 10_000;

  try {
    // 1. First email sends immediately
    const r1 = await reserveEmailSlot(client, {
      senderId: testSenderId,
      nowMs: baseHourMs,
      senderHourlyLimit: 2,
      globalHourlyLimit: 0,
      minDelayMs: 2000,
    });
    assert.equal(r1.action, 'SEND_NOW');
    assert.equal(r1.rateLimitHit, false);

    // 2. Second email within minDelayMs is throttled by 2000ms in the same hour
    const r2 = await reserveEmailSlot(client, {
      senderId: testSenderId,
      nowMs: baseHourMs + 100,
      senderHourlyLimit: 2,
      globalHourlyLimit: 0,
      minDelayMs: 2000,
    });
    assert.equal(r2.action, 'THROTTLE_DELAY');
    assert.equal(r2.targetMs, baseHourMs + 2000);
    assert.equal(r2.reservedHour, Math.floor(baseHourMs / 3600000));

    // 3. When r2 wakes up at its reserved slot, it sends without double-counting
    const r2Wake = await reserveEmailSlot(client, {
      senderId: testSenderId,
      nowMs: r2.targetMs,
      senderHourlyLimit: 2,
      globalHourlyLimit: 0,
      minDelayMs: 2000,
      reservedHour: r2.reservedHour,
      reservedSlotMs: r2.reservedSlotMs,
    });
    assert.equal(r2Wake.action, 'SEND_NOW');
    assert.equal(r2Wake.currentHourCount, 2);

    // 4. Third email exceeds hourlyLimit=2 -> RATE_LIMITED, triggers rateLimitHit=true once, moves to next hour
    const r3 = await reserveEmailSlot(client, {
      senderId: testSenderId,
      nowMs: baseHourMs + 2500,
      senderHourlyLimit: 2,
      globalHourlyLimit: 0,
      minDelayMs: 2000,
    });
    assert.equal(r3.action, 'RATE_LIMITED');
    assert.equal(r3.rateLimitHit, true);
    assert.equal(r3.reservedHour, Math.floor(baseHourMs / 3600000) + 1);

    // 5. Fourth email also overflows into next hour, staggered by minDelayMs, and does NOT re-trigger Slack spam
    const r4 = await reserveEmailSlot(client, {
      senderId: testSenderId,
      nowMs: baseHourMs + 2600,
      senderHourlyLimit: 2,
      globalHourlyLimit: 0,
      minDelayMs: 2000,
    });
    assert.equal(r4.action, 'RATE_LIMITED');
    assert.equal(r4.rateLimitHit, false);
    assert.equal(r4.targetMs, r3.targetMs + 2000);
  } finally {
    const keys = await client.keys(`ratelimit:*${testSenderId}*`);
    if (keys.length > 0) await client.del(...keys);
    await client.quit();
  }
});
