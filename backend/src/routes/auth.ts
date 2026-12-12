import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { env } from '../config/env';
import {
  AUTH_COOKIE_NAME,
  registerOrLoginWithPassword,
  signAuthToken,
  upsertGoogleUser,
} from '../services/auth';
import { ensureDefaultSendersForUser } from '../services/ethereal';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth';

const router = Router();
const STATE_COOKIE_NAME = 'reachinbox_oauth_state';

const passwordAuthSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().optional(),
});

function setAuthCookie(res: Response, token: string): void {
  const isProd = env.nodeEnv === 'production';
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

router.get('/google', (req: Request, res: Response) => {
  if (!env.googleClientId || !env.googleClientSecret) {
    res.redirect(`${env.frontendUrl}/login?error=google_oauth_not_configured`);
    return;
  }

  const state = crypto.randomBytes(24).toString('hex');
  res.cookie(STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 10 * 60 * 1000,
    path: '/',
  });

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', env.googleClientId);
  url.searchParams.set('redirect_uri', env.googleRedirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('state', state);

  res.redirect(url.toString());
});

router.get('/google/callback', async (req: Request, res: Response) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const storedState = req.cookies?.[STATE_COOKIE_NAME];

    if (!code || !state || !storedState || state !== storedState) {
      res.redirect(`${env.frontendUrl}/login?error=invalid_oauth_state`);
      return;
    }

    res.clearCookie(STATE_COOKIE_NAME, { path: '/' });

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: env.googleRedirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResponse.ok) {
      const details = await tokenResponse.text();
      console.error('[Google OAuth] Token exchange failed:', details);
      res.redirect(`${env.frontendUrl}/login?error=google_token_exchange_failed`);
      return;
    }

    const tokenData = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      res.redirect(`${env.frontendUrl}/login?error=missing_access_token`);
      return;
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!profileRes.ok) {
      res.redirect(`${env.frontendUrl}/login?error=google_profile_failed`);
      return;
    }

    const profile = (await profileRes.json()) as {
      id: string;
      email: string;
      name?: string;
      picture?: string;
    };

    const user = await upsertGoogleUser({
      googleId: profile.id,
      email: profile.email,
      name: profile.name || profile.email.split('@')[0],
      avatarUrl: profile.picture || null,
    });

    await ensureDefaultSendersForUser(user.id, user.name);
    const jwtToken = signAuthToken(user);
    setAuthCookie(res, jwtToken);

    res.redirect(`${env.frontendUrl}/dashboard`);
  } catch (err) {
    console.error('[Google OAuth] Callback error:', err);
    res.redirect(`${env.frontendUrl}/login?error=oauth_callback_error`);
  }
});

router.post('/login', async (req: Request, res: Response) => {
  try {
    const parsed = passwordAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password (min 6 chars) required' });
      return;
    }

    const user = await registerOrLoginWithPassword(parsed.data);
    await ensureDefaultSendersForUser(user.id, user.name);

    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.json({ user, token });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication failed';
    res.status(401).json({ error: message });
  }
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

router.post('/logout', (_req: Request, res: Response) => {
  const isProd = env.nodeEnv === 'production';
  res.clearCookie(AUTH_COOKIE_NAME, {
    path: '/',
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
  });
  res.json({ ok: true });
});

export default router;
