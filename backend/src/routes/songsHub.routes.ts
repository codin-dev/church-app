import { Router, type NextFunction, type Request, type Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { authenticate, requireAdmin } from '../middleware/auth';
import { connectHub, disconnectHub, hubStatus } from '../oidc/enrollment';
import type { AuthenticatedRequest } from '../types';
import { NotFoundError } from '../utils/errors';

const router = Router();

/** The songs hub is off unless SONGS_HUB=on; read per request, so turning it on or off needs no new routes */
function songsHubEnabled(_req: Request, _res: Response, next: NextFunction): void {
  if (process.env.SONGS_HUB === 'on') next();
  else next(new NotFoundError());
}

router.use(songsHubEnabled, authenticate, requireAdmin);

router.get('/', asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await hubStatus() });
}));

router.post('/connect', asyncHandler(async (req: AuthenticatedRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  await connectHub(code, req.user!.id);
  res.json({ success: true, data: await hubStatus() });
}));

router.delete('/', asyncHandler(async (req: AuthenticatedRequest, res) => {
  await disconnectHub(req.user!.id);
  res.json({ success: true, data: await hubStatus() });
}));

export default router;
