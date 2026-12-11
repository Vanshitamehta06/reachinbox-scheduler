import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { env } from '../config/env';
import { redis } from '../redis/client';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';
import {
  deleteSlackConnectionForUser,
  getSlackConnectionForUser,
  upsertSlackConnection,
} from '../services/slack';

const router = Router();

router.get('/connect', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!env.slackClientId || !env.slackClientSecret) {
    res.redirect(`${env.frontendUrl}/dashboard?slack=error_slack_oauth_not_configured`);
    return;
  }

  const state = crypto.randomBytes(24).toString('hex');
  await redis.set(`slack:oauth:state:${state}`, req.user!.id, 'EX', 600);

  const url = new URL('https://slack.com/oauth/v2/authorize');
  url.searchParams.set('client_id', env.slackClientId);
  url.searchParams.set('scope', 'incoming-webhook,chat:write');
  url.searchParams.set('redirect_uri', env.slackRedirectUri);
  url.searchParams.set('state', state);

  res.redirect(url.toString());
});

router.get('/callback', async (req: Request, res: Response) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state) {
      res.redirect(`${env.frontendUrl}/dashboard?slack=error_missing_params`);
      return;
    }

    const stateKey = `slack:oauth:state:${state}`;
    const userId = await redis.get(stateKey);
    if (!userId) {
      res.redirect(`${env.frontendUrl}/dashboard?slack=error_invalid_state`);
      return;
    }
    await redis.del(stateKey);

    const tokenRes = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.slackClientId,
        client_secret: env.slackClientSecret,
        code,
        redirect_uri: env.slackRedirectUri,
      }),
    });

    const data = (await tokenRes.json()) as {
      ok: boolean;
      error?: string;
      access_token?: string;
      team?: { id?: string; name?: string };
      incoming_webhook?: { url?: string; channel?: string; channel_id?: string };
    };

    if (!data.ok) {
      console.error('[Slack OAuth] Access error:', data.error);
      res.redirect(`${env.frontendUrl}/dashboard?slack=error_${data.error || 'oauth_failed'}`);
      return;
    }

    await upsertSlackConnection({
      userId,
      teamId: data.team?.id || null,
      teamName: data.team?.name || null,
      channelId: data.incoming_webhook?.channel_id || null,
      channelName: data.incoming_webhook?.channel || null,
      accessToken: data.access_token || null,
      webhookUrl: data.incoming_webhook?.url || null,
    });

    res.redirect(`${env.frontendUrl}/dashboard?slack=connected`);
  } catch (err) {
    console.error('[Slack OAuth] Callback error:', err);
    res.redirect(`${env.frontendUrl}/dashboard?slack=error_callback`);
  }
});

router.get('/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conn = await getSlackConnectionForUser(req.user!.id);
    if (!conn) {
      res.json({ connected: false, configured: Boolean(env.slackClientId && env.slackClientSecret) });
      return;
    }
    res.json({
      connected: true,
      configured: Boolean(env.slackClientId && env.slackClientSecret),
      teamName: conn.team_name,
      channelName: conn.channel_name,
    });
  } catch (err) {
    console.error('[Slack] Status error:', err);
    res.status(500).json({ error: 'Failed to inspect Slack status' });
  }
});

router.delete('/disconnect', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await deleteSlackConnectionForUser(req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[Slack] Disconnect error:', err);
    res.status(500).json({ error: 'Failed to disconnect Slack' });
  }
});

export default router;
