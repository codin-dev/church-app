import { Router, type NextFunction, type Request, type Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { authenticate, authorize, requireAdmin } from '../middleware/auth';
import { isAdmin } from '../access/checks';
import { isModuleOn } from '../modules/moduleState';
import { connectHub, disconnectHub, hubLink, hubStatus } from '../oidc/enrollment';
import type { AuthenticatedRequest } from '../types';
import { NotFoundError } from '../utils/errors';

const router = Router();

/** The hub link belongs to the songs module; with the module off it does not exist (404, so the menu just hides) */
async function songsModuleOn(_req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (await isModuleOn('songs')) next();
    else next(new NotFoundError());
  } catch (error) {
    next(error);
  }
}

/**
 * Where "Cântări" leads: the hub's login page for this church, or (not connected) whether the user may connect one.
 * `canConnect` uses isAdmin, the same rule requireAdmin applies to the settings routes below.
 */
router.get('/link', authenticate, authorize('view_songs'), songsModuleOn, asyncHandler(async (req: AuthenticatedRequest, res) => {
  res.json({ success: true, data: await hubLink(isAdmin(req.user!)) });
}));

router.use(authenticate, requireAdmin);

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
