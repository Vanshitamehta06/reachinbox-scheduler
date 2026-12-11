import { Router, Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import {
  createSenderForUser,
  ensureDefaultSendersForUser,
  listUserSenders,
} from '../services/ethereal';

const router = Router();
router.use(requireAuth);

const createSenderSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().optional(),
  smtpUser: z.string().optional(),
  smtpPass: z.string().optional(),
  smtpHost: z.string().optional(),
  smtpPort: z.number().int().positive().optional(),
});

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    let senders = await listUserSenders(req.user!.id);
    if (senders.length === 0) {
      senders = await ensureDefaultSendersForUser(req.user!.id, req.user!.name);
    }
    res.json({
      senders: senders.map((s) => ({
        id: s.id,
        name: s.name,
        email: s.email,
        smtpHost: s.smtp_host,
        smtpPort: s.smtp_port,
        isDefault: s.is_default,
        createdAt: s.created_at,
      })),
    });
  } catch (err) {
    console.error('[Senders] List error:', err);
    res.status(500).json({ error: 'Failed to load senders' });
  }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = createSenderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sender payload', details: parsed.error.flatten() });
      return;
    }

    const sender = await createSenderForUser({
      userId: req.user!.id,
      ...parsed.data,
    });

    res.status(201).json({
      sender: {
        id: sender.id,
        name: sender.name,
        email: sender.email,
        smtpHost: sender.smtp_host,
        smtpPort: sender.smtp_port,
        isDefault: sender.is_default,
        createdAt: sender.created_at,
      },
    });
  } catch (err) {
    console.error('[Senders] Create error:', err);
    res.status(500).json({ error: 'Failed to create Ethereal sender' });
  }
});

export default router;
