import { Queue } from 'bullmq';
import { createRedisClient } from '../redis/client';
import { EmailJobPayload } from '../types';

export const EMAIL_QUEUE_NAME = 'email-send-queue';

export const queueConnection = createRedisClient('bullmq-queue');

export const emailQueue = new Queue<EmailJobPayload>(EMAIL_QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: {
      age: 86400,
      count: 1000,
    },
    removeOnFail: false,
  },
});

export async function enqueueEmailJob(
  payload: EmailJobPayload,
  scheduledAt: Date
): Promise<void> {
  const delay = Math.max(0, scheduledAt.getTime() - Date.now());
  await emailQueue.add('send-email', payload, {
    delay,
    jobId: payload.emailId,
  });
}
