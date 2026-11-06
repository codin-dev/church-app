import rateLimit from 'express-rate-limit';
import { AuthenticatedRequest } from '../types';

/**
 * Per-account limiter for signed-in routes (the global API limiter skips authenticated requests).
 * Use after `authenticate`, so the key is the user id.
 */
export const userRateLimit = (max: number, windowMs: number) => rateLimit({
  windowMs,
  max,
  keyGenerator: (req) => `user:${(req as AuthenticatedRequest).user!.id}`,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: 'Prea multe cereri. Încercați din nou peste câteva minute.',
    });
  },
});
