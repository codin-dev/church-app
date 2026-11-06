import { NextFunction, Request, RequestHandler, Response } from 'express';
import { SetupService } from '../setup/SetupService';
import { AppError } from '../utils/errors';

export const SETUP_REQUIRED_MESSAGE = 'Aplicația nu a fost configurată încă.';

// What stays reachable while setup is incomplete. Everything else answers 503, so a route added later is
// closed by default. Under /auth only these exact paths: /auth/register and the account claim stay refused.
// /legal: only the two public texts, which the documents step of the wizard links to
const OPEN_EXACT = ['/auth/login', '/auth/refresh', '/auth/me', '/legal/privacy-policy', '/legal/terms-of-service'];
const OPEN_PREFIXES = ['/setup', '/settings', '/public/church', '/servant-types'];

/** `path` is relative to the API prefix; compared in lower case because Express matches routes that way too */
const isOpen = (path: string): boolean => {
  const clean = path.length > 1 ? path.replace(/\/+$/, '').toLowerCase() : path;
  return OPEN_EXACT.includes(clean) || OPEN_PREFIXES.some(prefix => clean === prefix || clean.startsWith(`${prefix}/`));
};

/** Answers 503 on the API until the first-run setup is complete. A failed read answers 500: never open by accident */
/** Mount it with `app.use(apiPrefix, requireSetupComplete())`, so Express's own matcher decides what is under the API */
export function requireSetupComplete(setup: Pick<SetupService, 'isComplete'> = new SetupService()): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (await setup.isComplete()) return next();
      if (isOpen(req.path)) return next();
      next(new AppError(503, SETUP_REQUIRED_MESSAGE));
    } catch (error) {
      next(error);
    }
  };
}
