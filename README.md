# ReachInbox — Full-Stack Email Job Scheduler

A production-grade email scheduling service and dashboard built with **TypeScript, Express.js, BullMQ + Redis, PostgreSQL, Elasticsearch, Ethereal Email (SMTP), Slack OAuth, Google OAuth, and React + Tailwind CSS**.

---

## Architecture Overview

```
React + Tailwind Frontend (Vite :5173)
   │  Google OAuth / Email Login, Compose + CSV Lead Parser,
   │  Scheduled/Sent Views, Search, Connect Slack
   ▼
Express.js API (:4000)
   ├── PostgreSQL          Source of truth (users, senders, campaigns, emails, slack_connections)
   ├── BullMQ + Redis AOF  Persistent delayed job scheduler (NO cron jobs)
   ├── Bull Board          Live queue visibility at /admin/queues
   ├── Atomic Lua Limiter  Distributed per-sender & global hourly limits + min delay spacing
   ├── Ethereal SMTP       Multi-sender email delivery + preview URLs
   ├── Elasticsearch       Full-text email search across subjects, recipients, senders, bodies
   └── Slack OAuth + API   Live Slack alert the moment a sender hits an hourly rate limit
```

### 1. How Scheduling Works (Zero Cron Jobs)
- **No cron libraries** (`node-cron`, `agenda`, `crontab`) or polling timers are used anywhere.
- When `POST /api/emails/schedule` is called:
  1. Leads are deduplicated per campaign and persisted inside a PostgreSQL transaction (`email_campaigns` + `emails` with `status = 'scheduled'`).
  2. Each email is enqueued into BullMQ (`email-send-queue`) as a delayed job with `delay = max(0, scheduledAt - now)` and `jobId = email.id`.
  3. All scheduled emails are bulk-indexed into Elasticsearch.

### 2. Persistence Across Restarts & Idempotency
- **Redis Persistence:** Configured with `--appendonly yes` and `--maxmemory-policy noeviction` so BullMQ delayed jobs survive server and container restarts.
- **Deterministic Job IDs:** BullMQ jobs use `jobId = email.id`, preventing duplicate jobs for the same email row.
- **Database State Guard:** Before sending, the worker checks `email.status === 'sent'` and atomically transitions the row to `'processing'`. Already-sent emails are never re-sent on restart or retry.
- **Startup Reconciler (`src/queue/recovery.ts`):** Runs once on server boot (not on a timer) to reset any interrupted `'processing'` rows and re-enqueue any pending `'scheduled'` / `'rate_limited'` rows missing from Redis.

### 3. Rate Limiting, Concurrency & Behavior Under Load (1,000+ Emails)
- **Worker Concurrency:** Configured via `WORKER_CONCURRENCY` (default `5`). Multiple workers/instances share state strictly through Redis + PostgreSQL—never in-memory counters.
- **Minimum Delay Between Emails:** Enforced via `MIN_DELAY_BETWEEN_EMAILS_MS` (default `2000` ms = 2 seconds) and optional campaign-level `delayBetweenEmailsSeconds` (`Math.max(envFloor, campaignDelay)`).
- **Atomic Redis Lua Rate Limiter (`src/redis/rateLimiter.ts`):**
  - Uses per-sender hour keys (`ratelimit:sender:{senderId}:{hourBucket}`), optional global hour keys (`ratelimit:global:{hourBucket}`), and a per-sender slot cursor (`ratelimit:next_send:{senderId}`).
  - If two parallel workers wake up simultaneously, only one gets `SEND_NOW`; the other receives `THROTTLE_DELAY` and is cleanly moved via `job.moveToDelayed(targetMs, token)` + `DelayedError` without failing or blocking worker threads.
  - **Hourly Limit Overflow (1,000+ burst):** Jobs exceeding `MAX_EMAILS_PER_HOUR_PER_SENDER` (or campaign `hourlyLimit`) are **never dropped or failed**. The Lua script walks forward hour-by-hour (`H+1`, `H+2`, ...) and reserves staggered slots (`futureCursor`) in the next available hour windows, preventing thundering-herd retries at hour rollovers and preserving send order.
  - **Trade-off:** Reserving future-hour slots eagerly in Redis guarantees zero thundering-herd spikes and smooth order preservation; the trade-off is that cancelling a queued batch later does not reclaim already-incremented future-hour counters until their TTL expires.

### 4. Live Slack Notifications on Rate Limit Hit
- Users click **Connect Slack** in the dashboard to complete a real Slack OAuth v2 flow (`/api/slack/connect` → `/api/slack/callback`), persisting the workspace token/incoming webhook per user in PostgreSQL.
- The moment a sender saturates an hour window, Redis `SET ... NX` ensures `notifySlackRateLimitHit()` fires **once** for that sender + hour window, posting a live Block Kit alert to their Slack channel.
- If Slack is disconnected, rate-limit handling proceeds without errors; once connected, alerts start working immediately with no redeploy.

---

## Feature Checklist Mapped to Requirements

| Area | Implemented Feature | Location |
|---|---|---|
| **Backend Scheduler** | Express + TypeScript API, BullMQ delayed jobs (no cron) | `backend/src/routes/emails.ts`, `backend/src/queue/emailQueue.ts` |
| **Persistence & Idempotency** | PostgreSQL schema, Redis AOF, `jobId` dedup, startup reconciler | `backend/src/db/migrate.ts`, `backend/src/queue/recovery.ts` |
| **Rate Limiting & Concurrency** | Atomic Redis Lua limiter, configurable concurrency & min delay (`2000ms`) | `backend/src/redis/rateLimiter.ts`, `backend/src/queue/emailWorker.ts` |
| **Multi-Sender SMTP** | Ethereal Email auto-provisioning + custom Ethereal senders + preview URLs | `backend/src/services/ethereal.ts`, `backend/src/routes/senders.ts` |
| **Search & Queue UI** | Elasticsearch indexing & search + Bull Board at `/admin/queues` | `backend/src/services/elasticsearch.ts`, `backend/src/app.ts` |
| **Live Slack Alerts** | Real Slack OAuth v2 + live Block Kit webhook/API alert on limit hit | `backend/src/routes/slack.ts`, `backend/src/services/slack.ts` |
| **Frontend Auth & Shell** | Real Google OAuth login, header/sidebar avatar + logout, Figma layout | `frontend/src/pages/LoginPage.tsx`, `frontend/src/components/layout/` |
| **Frontend Workflows** | Compose view, CSV/TXT lead parser with count, Send Later popover, Scheduled/Sent/Detail views | `frontend/src/components/email/` |

---

## Setup & Running Locally

### Prerequisites
- Node.js 20+ and npm
- Docker & Docker Compose (for PostgreSQL, Redis, Elasticsearch)
- Google OAuth 2.0 Client ID/Secret ([Google Cloud Console](https://console.cloud.google.com/apis/credentials))
- Slack App OAuth Client ID/Secret ([Slack API](https://api.slack.com/apps)) with `incoming-webhook` and `chat:write` bot scopes

### 1. Start Infrastructure (Postgres, Redis, Elasticsearch)
```bash
docker compose up -d
```

### 2. Configure Backend Environment
```bash
cd backend
cp .env.example .env
```
Fill in your credentials in `backend/.env`:
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=http://localhost:4000/api/auth/google/callback`
- `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_REDIRECT_URI=http://localhost:4000/api/slack/callback`
- `ETHEREAL_AUTO_PROVISION=true` (automatically creates Ethereal test sender accounts per user; or supply `ETHEREAL_ACCOUNTS_JSON`)
- Rate limit tuning:
  - `WORKER_CONCURRENCY=5`
  - `MIN_DELAY_BETWEEN_EMAILS_MS=2000` (minimum 2 seconds between sends)
  - `MAX_EMAILS_PER_HOUR_PER_SENDER=50`
  - `MAX_EMAILS_PER_HOUR_GLOBAL=0` (`0` disables global cap; set > 0 to enforce across all senders)

### 3. Install, Migrate & Run Backend
```bash
cd backend
npm install
npm run migrate
npm run dev
```
- API runs at `http://localhost:4000`
- Live BullMQ Dashboard runs at `http://localhost:4000/admin/queues`
- Optional standalone worker process: `npm run worker`

### 4. Install & Run Frontend
```bash
cd frontend
npm install
npm run dev
```
- Frontend runs at `http://localhost:5173` (proxies `/api` and `/admin/queues` to `:4000`).

### 5. Run Tests
```bash
cd backend
npm test
```

---

## Assumptions & Trade-offs
1. **Ethereal Auto-Provisioning:** When `ETHEREAL_ACCOUNTS_JSON` is not provided, the backend automatically provisions two Ethereal SMTP accounts per user via `nodemailer.createTestAccount()` so multi-sender flows work out of the box, and stores the Ethereal preview URL for every sent email.
2. **Elasticsearch Graceful Fallback:** If Elasticsearch is still booting or temporarily unreachable, `GET /api/emails?q=...` falls back cleanly to PostgreSQL `ILIKE` filtering and indicates the active search engine (`Elasticsearch` vs `DB Search`) in the UI search pill.
3. **Auth Dual Support:** Google OAuth 2.0 is the primary authentication path; the email/password form visible in the Figma login frame is also backed by PostgreSQL (`bcryptjs` + HTTP-only JWT cookie) for local testing.
