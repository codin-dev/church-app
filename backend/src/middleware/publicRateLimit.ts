import { createHmac } from 'crypto';
import { NextFunction, Request, RequestHandler, Response } from 'express';
import { pool } from '../config/database';
import { config } from '../config/env';
import { Logger } from '../utils/logger';
import { rateLimitAddress } from '../utils/rateLimitAddress';

const logger = new Logger('PublicRateLimit');

const cleanupTimer = setInterval(() => {
  void pool.query(
    `DELETE FROM public_api_rate_limits
     WHERE window_started_at < CURRENT_TIMESTAMP - INTERVAL '1 day'`
  ).catch(error => {
    logger.warn('Public API rate limit cleanup failed', {
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
  });
}, 60 * 60 * 1000);
cleanupTimer.unref();

export const publicRateLimit = (
  routeKey: string,
  max: number,
  windowMs: number
): RequestHandler => async (req: Request, res: Response, next: NextFunction) => {
  const ipAddress = rateLimitAddress(req.ip || req.socket.remoteAddress || 'unknown');
  const ipHash = createHmac('sha256', config.publicCertificate.verificationSecret)
    .update(`public-rate-limit:${ipAddress}`)
    .digest('hex');

  try {
    const result = await pool.query(
      `INSERT INTO public_api_rate_limits (route_key, ip_hash, window_started_at, request_count)
       VALUES ($1, $2, CURRENT_TIMESTAMP, 1)
       ON CONFLICT (route_key, ip_hash) DO UPDATE
       SET window_started_at = CASE
             WHEN public_api_rate_limits.window_started_at <=
               CURRENT_TIMESTAMP - ($3 * INTERVAL '1 millisecond')
             THEN CURRENT_TIMESTAMP
             ELSE public_api_rate_limits.window_started_at
           END,
           request_count = CASE
             WHEN public_api_rate_limits.window_started_at <=
               CURRENT_TIMESTAMP - ($3 * INTERVAL '1 millisecond')
             THEN 1
             ELSE LEAST(public_api_rate_limits.request_count + 1, $4)
           END
       RETURNING request_count, window_started_at`,
      [routeKey, ipHash, windowMs, max + 1]
    );

    const { request_count: requestCount, window_started_at: windowStartedAt } = result.rows[0];
    const resetTime = new Date(new Date(windowStartedAt).getTime() + windowMs);
    const resetSeconds = Math.max(0, Math.ceil((resetTime.getTime() - Date.now()) / 1000));
    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', Math.max(0, max - Number(requestCount)));
    res.setHeader('RateLimit-Reset', resetSeconds);

    if (Number(requestCount) > max) {
      res.setHeader('Retry-After', resetSeconds);
      res.status(429).json({
        success: false,
        message: 'Prea multe încercări. Așteptați puțin și încercați din nou.',
      });
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
};
