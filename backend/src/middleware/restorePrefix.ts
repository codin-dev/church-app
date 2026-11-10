import { RequestHandler } from 'express';
import { Logger } from '../utils/logger';

function startsWithSegment(url: string, base: string): boolean {
  if (!url.startsWith(base)) return false;
  const next = url.charAt(base.length);
  return next === '' || next === '/' || next === '?';
}

/**
 * Coolify strips the API prefix unless "Keep prefixes" is on. Put it back so the routes still match,
 * and say so once in the log. The health endpoints live outside the prefix and are left alone.
 */
export function restorePrefix(prefix: string, logger: Pick<Logger, 'warn'> = new Logger('RestorePrefix')): RequestHandler {
  let warned = false;
  return (req, _res, next) => {
    if (!startsWithSegment(req.url, prefix) && !startsWithSegment(req.url, '/health')) {
      req.url = prefix + req.url;
      if (!warned) {
        warned = true;
        logger.warn(`Coolify a tăiat prefixul ${prefix}. În Coolify, la Backend, alegeți „Path prefixes: Keep prefixes”.`);
      }
    }
    next();
  };
}
