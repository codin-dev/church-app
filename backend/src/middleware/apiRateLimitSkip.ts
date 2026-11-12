import jwt from 'jsonwebtoken';
import type { Request } from 'express';
import { config } from '../config/env';

/**
 * Whether a request is signed in with a valid access token, so the global limit can let it through. Only the
 * signature and expiry are checked (no database): a made-up `Authorization` header no longer skips the limit,
 * and a real token is checked in full by `authenticate` later.
 */
export function hasValidAccessToken(req: Request): boolean {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return false;
  try {
    jwt.verify(header.slice('Bearer '.length), config.jwt.secret);
    return true;
  } catch {
    return false;
  }
}
