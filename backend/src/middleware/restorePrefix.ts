import { RequestHandler } from 'express';
import { Logger } from '../utils/logger';

function startsWithSegment(url: string, base: string): boolean {
  if (!url.startsWith(base)) return false;
  const next = url.charAt(base.length);
  return next === '' || next === '/' || next === '?';
}

/** The health routes live outside the API prefix (health.routes.ts) */
const HEALTH_PATHS = ['/health', '/ready', '/live'];

/**
 * Coolify strips the API prefix unless "Keep prefixes" is on. Put it back so the routes still match,
 * and say so once in the log. The health endpoints live outside the prefix and are left alone.
 */
export function restorePrefix(prefix: string, logger: Pick<Logger, 'warn'> = new Logger('RestorePrefix')): RequestHandler {
  let warned = false;
  return (req, _res, next) => {
    if (!startsWithSegment(req.url, prefix) && !HEALTH_PATHS.some((path) => startsWithSegment(req.url, path))) {
      req.url = prefix + req.url;
      // Libraries mounted below (oidc-provider) derive their mount path from originalUrl, so it gets the prefix too
      req.originalUrl = prefix + req.originalUrl;
      if (!warned) {
        warned = true;
        logger.warn(`Coolify a tăiat prefixul ${prefix}. În Coolify, la Backend, alegeți „Path prefixes: Keep prefixes”.`);
      }
    }
    next();
  };
}
