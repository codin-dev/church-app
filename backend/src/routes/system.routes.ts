import { Router, Request, Response } from 'express';
import { authenticate, requireAdminOrSecretary } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { appVersion } from '../config/version';
import { AuthenticatedRequest } from '../types';
import { ValidationError } from '../utils/errors';
import { ReleaseNoticeKind, ReleaseNoticeRepository } from '../repositories/ReleaseNoticeRepository';
import { updateFeed } from '../services/releaseNotice/UpdateFeedService';
import { bundledChangelog } from '../services/releaseNotice/bundledChangelog';
import { latestVersion, ReleaseNoticeService } from '../services/releaseNotice/ReleaseNoticeService';

const router = Router();
const repo = new ReleaseNoticeRepository();
const NOT_CURRENT = 'Notificarea nu mai este actuală';
const KINDS: ReleaseNoticeKind[] = ['update_available', 'whats_new'];
const VERSION = /^\d+\.\d+\.\d+$/;

const noticeService = () => new ReleaseNoticeService({
  current: appVersion(),
  feed: () => updateFeed.releases(),
  changelog: bundledChangelog,
  repo,
});

router.get('/version', authenticate, requireAdminOrSecretary, (_req: Request, res: Response) => {
  const version = appVersion();
  res.json({ success: true, data: { version, latest: latestVersion(updateFeed.releases(), version) } });
});

router.get('/release-notice', authenticate, requireAdminOrSecretary, asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await noticeService().forUser(req.user!.id) });
  }
));

router.post('/release-notice/seen', authenticate, requireAdminOrSecretary, asyncHandler(
  async (req: AuthenticatedRequest, res: Response) => {
    const { kind, version } = (req.body ?? {}) as { kind?: unknown; version?: unknown };
    const valid = typeof kind === 'string' && KINDS.includes(kind as ReleaseNoticeKind)
      && typeof version === 'string' && VERSION.test(version);
    if (!valid) throw new ValidationError(NOT_CURRENT);
    const saved = await noticeService().markSeen(req.user!.id, kind as ReleaseNoticeKind, version as string);
    if (!saved) throw new ValidationError(NOT_CURRENT);
    res.status(204).end();
  }
));

// "Verifică dacă există o versiune nouă" in settings: reads the feed now (at most once a minute, see checkNow)
router.post('/update-check', authenticate, requireAdminOrSecretary, asyncHandler(
  async (_req: AuthenticatedRequest, res: Response) => {
    const configured = updateFeed.configured();
    const checked = configured && await updateFeed.checkNow();
    res.json({ success: true, data: { configured, checked, notice: noticeService().updateCheck() } });
  }
));

export default router;
