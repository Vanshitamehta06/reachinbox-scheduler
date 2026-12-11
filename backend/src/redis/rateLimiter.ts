import type Redis from 'ioredis';

export interface SlotReservationInput {
  senderId: string;
  nowMs: number;
  senderHourlyLimit: number;
  globalHourlyLimit: number;
  minDelayMs: number;
  reservedHour?: number;
  reservedSlotMs?: number;
}

export interface SlotReservationResult {
  action: 'SEND_NOW' | 'THROTTLE_DELAY' | 'RATE_LIMITED';
  targetMs: number;
  reservedHour: number;
  reservedSlotMs: number;
  rateLimitHit: boolean;
  hitHour: number;
  currentHourCount: number;
}

/**
 * Atomic Redis Lua script for distributed rate-limiting and minimum-delay pacing.
 *
 * Guarantees across arbitrary concurrent BullMQ workers / instances:
 * 1. Respects per-sender hourly quota (and optional global hourly quota).
 * 2. Enforces minimum delay between consecutive sends for the same sender.
 * 3. When an hourly window is full, reserves the next available future hour slot
 *    (no dropped jobs, no thundering herd at hour rollovers, order preserved).
 * 4. Emits rateLimitHit = 1 exactly once per sender per saturated hour window so
 *    Slack notifications fire immediately without spamming.
 */
const RESERVE_SLOT_LUA = `
local senderId = ARGV[1]
local nowMs = tonumber(ARGV[2])
local senderLimit = tonumber(ARGV[3])
local globalLimit = tonumber(ARGV[4])
local minDelayMs = tonumber(ARGV[5])
local prevReservedHour = tonumber(ARGV[6])
local prevReservedSlotMs = tonumber(ARGV[7])

local HOUR_MS = 3600000
local currentHour = math.floor(nowMs / HOUR_MS)

local function senderHourKey(h)
  return 'ratelimit:sender:' .. senderId .. ':' .. tostring(h)
end

local function globalHourKey(h)
  return 'ratelimit:global:' .. tostring(h)
end

local function nextSendKey()
  return 'ratelimit:next_send:' .. senderId
end

local function futureCursorKey(h)
  return 'ratelimit:cursor:' .. senderId .. ':' .. tostring(h)
end

local function notifiedKey(h)
  return 'ratelimit:notified:' .. senderId .. ':' .. tostring(h)
end

-- If this job already holds a reservation for the current hour, honor its slot without double-counting.
if prevReservedHour == currentHour and prevReservedSlotMs > 0 then
  if nowMs >= (prevReservedSlotMs - 50) then
    local curCount = tonumber(redis.call('GET', senderHourKey(currentHour)) or '0')
    return {'SEND_NOW', tostring(nowMs), tostring(currentHour), tostring(prevReservedSlotMs), '0', tostring(currentHour), tostring(curCount)}
  else
    local curCount = tonumber(redis.call('GET', senderHourKey(currentHour)) or '0')
    return {'THROTTLE_DELAY', tostring(prevReservedSlotMs), tostring(currentHour), tostring(prevReservedSlotMs), '0', tostring(currentHour), tostring(curCount)}
  end
end

-- Check current hour capacity
local sKey = senderHourKey(currentHour)
local gKey = globalHourKey(currentHour)
local sCount = tonumber(redis.call('GET', sKey) or '0')
local gCount = tonumber(redis.call('GET', gKey) or '0')

local currentFull = (sCount >= senderLimit) or (globalLimit > 0 and gCount >= globalLimit)

local nsKey = nextSendKey()
local nextSendMs = tonumber(redis.call('GET', nsKey) or '0')
local candidateSlotMs = math.max(nowMs, nextSendMs)
local candidateHour = math.floor(candidateSlotMs / HOUR_MS)

if (not currentFull) and (candidateHour == currentHour) then
  -- Allocate inside currentHour
  local newSCount = redis.call('INCR', sKey)
  redis.call('EXPIRE', sKey, 7200)
  if globalLimit > 0 then
    redis.call('INCR', gKey)
    redis.call('EXPIRE', gKey, 7200)
  end

  redis.call('SET', nsKey, tostring(candidateSlotMs + minDelayMs), 'EX', 7200)

  if candidateSlotMs <= (nowMs + 50) then
    return {'SEND_NOW', tostring(nowMs), tostring(currentHour), tostring(candidateSlotMs), '0', tostring(currentHour), tostring(newSCount)}
  else
    return {'THROTTLE_DELAY', tostring(candidateSlotMs), tostring(currentHour), tostring(candidateSlotMs), '0', tostring(currentHour), tostring(newSCount)}
  end
end

-- Current hour is saturated (either by count or min-delay spillover).
local hitNotification = 0
if currentFull then
  local setNotif = redis.call('SET', notifiedKey(currentHour), '1', 'EX', 7200, 'NX')
  if setNotif then
    hitNotification = 1
  end
end

-- Walk forward hour-by-hour to reserve the next available slot cleanly.
local startSearchHour = math.max(currentHour + 1, candidateHour)
for h = startSearchHour, startSearchHour + 240 do
  local fsKey = senderHourKey(h)
  local fgKey = globalHourKey(h)
  local fsCount = tonumber(redis.call('GET', fsKey) or '0')
  local fgCount = tonumber(redis.call('GET', fgKey) or '0')

  if fsCount < senderLimit and (globalLimit <= 0 or fgCount < globalLimit) then
    local hourStartMs = h * HOUR_MS
    local cKey = futureCursorKey(h)
    local existingCursor = tonumber(redis.call('GET', cKey) or '0')
    local targetMs
    if existingCursor == 0 then
      targetMs = math.max(hourStartMs, nextSendMs)
    else
      targetMs = existingCursor + minDelayMs
    end

    -- Ensure targetMs still stays within hour h; otherwise continue to next hour
    if math.floor(targetMs / HOUR_MS) == h then
      local ttl = (h - currentHour + 2) * 3600
      redis.call('INCR', fsKey)
      redis.call('EXPIRE', fsKey, ttl)
      if globalLimit > 0 then
        redis.call('INCR', fgKey)
        redis.call('EXPIRE', fgKey, ttl)
      end
      redis.call('SET', cKey, tostring(targetMs), 'EX', ttl)

      return {'RATE_LIMITED', tostring(targetMs), tostring(h), tostring(targetMs), tostring(hitNotification), tostring(currentHour), tostring(sCount)}
    end
  end
end

-- Fallback 24h later if somehow 10 days are saturated
local fallbackHour = currentHour + 241
local fallbackMs = fallbackHour * HOUR_MS
return {'RATE_LIMITED', tostring(fallbackMs), tostring(fallbackHour), tostring(fallbackMs), tostring(hitNotification), tostring(currentHour), tostring(sCount)}
`;

export async function reserveEmailSlot(
  redisClient: Redis,
  input: SlotReservationInput
): Promise<SlotReservationResult> {
  const raw = (await redisClient.eval(
    RESERVE_SLOT_LUA,
    0,
    input.senderId,
    String(Math.floor(input.nowMs)),
    String(Math.max(1, input.senderHourlyLimit)),
    String(Math.max(0, input.globalHourlyLimit)),
    String(Math.max(0, input.minDelayMs)),
    String(input.reservedHour ?? -1),
    String(input.reservedSlotMs ?? -1)
  )) as [string, string, string, string, string, string, string];

  return {
    action: raw[0] as SlotReservationResult['action'],
    targetMs: Number(raw[1]),
    reservedHour: Number(raw[2]),
    reservedSlotMs: Number(raw[3]),
    rateLimitHit: raw[4] === '1',
    hitHour: Number(raw[5]),
    currentHourCount: Number(raw[6]),
  };
}
