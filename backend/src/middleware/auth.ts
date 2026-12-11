import { Request, Response, NextFunction } from 'express';
import { AUTH_COOKIE_NAME, findUserById, verifyAuthToken } from '../services/auth';
import { User } from '../types';

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined;
    const token = req.cookies?.[AUTH_COOKIE_NAME] || bearer;

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const payload = verifyAuthToken(token);
    const user = await findUserById(payload.userId);
    if (!user) {
      res.status(401).json({ error: 'User session no longer exists' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}
