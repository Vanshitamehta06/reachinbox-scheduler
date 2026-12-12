import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { env } from './config/env';
import { emailQueue } from './queue/emailQueue';
import authRoutes from './routes/auth';
import slackRoutes from './routes/slack';
import senderRoutes from './routes/senders';
import emailRoutes from './routes/emails';
import healthRoutes from './routes/health';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  const allowedOrigins = env.frontendUrl
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          /^https:\/\/reachinbox-scheduler[a-z0-9-]*\.vercel\.app$/i.test(origin)
        ) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());

  // Live BullMQ Dashboard at /admin/queues
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath('/admin/queues');
  createBullBoard({
    queues: [new BullMQAdapter(emailQueue)],
    serverAdapter,
  });
  app.use('/admin/queues', serverAdapter.getRouter());

  // Root status route
  app.get('/', (_req, res) => {
    res.json({
      service: 'ReachInbox Email Job Scheduler API',
      health: '/api/health',
      queues: '/admin/queues',
    });
  });

  // API Routes
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/slack', slackRoutes);
  app.use('/api/senders', senderRoutes);
  app.use('/api/emails', emailRoutes);

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[Express] Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
