import { Router, Request, Response } from 'express';
import { authenticate, requireAdmin } from '../middleware/auth';
import { appVersion } from '../config/version';

const router = Router();

router.get('/version', authenticate, requireAdmin, (_req: Request, res: Response) => {
  res.json({ success: true, data: { version: appVersion() } });
});

export default router;
