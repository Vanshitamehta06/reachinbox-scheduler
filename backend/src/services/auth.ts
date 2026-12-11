import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { pool } from '../db/pool';
import { env } from '../config/env';
import { JwtUserPayload, User } from '../types';

export const AUTH_COOKIE_NAME = 'reachinbox_token';

export function signAuthToken(user: Pick<User, 'id' | 'email'>): string {
  const payload: JwtUserPayload = { userId: user.id, email: user.email };
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): JwtUserPayload {
  return jwt.verify(token, env.jwtSecret) as JwtUserPayload;
}

export async function findUserById(id: string): Promise<User | null> {
  const result = await pool.query<User>(
    `SELECT id, email, name, avatar_url, google_id, created_at, updated_at
     FROM users WHERE id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

export async function upsertGoogleUser(params: {
  googleId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}): Promise<User> {
  const result = await pool.query<User>(
    `INSERT INTO users (email, name, avatar_url, google_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE SET
       google_id = COALESCE(EXCLUDED.google_id, users.google_id),
       name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
       avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url),
       updated_at = NOW()
     RETURNING id, email, name, avatar_url, google_id, created_at, updated_at`,
    [params.email.toLowerCase(), params.name, params.avatarUrl, params.googleId]
  );
  return result.rows[0];
}

export async function registerOrLoginWithPassword(params: {
  email: string;
  password: string;
  name?: string;
}): Promise<User> {
  const email = params.email.trim().toLowerCase();
  const existing = await pool.query<User & { password_hash: string | null }>(
    `SELECT id, email, name, avatar_url, google_id, password_hash, created_at, updated_at
     FROM users WHERE email = $1`,
    [email]
  );

  if (existing.rows[0]) {
    const userRow = existing.rows[0];
    if (!userRow.password_hash) {
      throw new Error('This account uses Google Sign-In. Please click "Login with Google".');
    }
    const valid = await bcrypt.compare(params.password, userRow.password_hash);
    if (!valid) {
      throw new Error('Invalid email or password');
    }
    const { password_hash: _ph, ...user } = userRow;
    return user;
  }

  const hash = await bcrypt.hash(params.password, 10);
  const derivedName =
    params.name?.trim() ||
    email
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const created = await pool.query<User>(
    `INSERT INTO users (email, name, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, email, name, avatar_url, google_id, created_at, updated_at`,
    [email, derivedName, hash]
  );
  return created.rows[0];
}
