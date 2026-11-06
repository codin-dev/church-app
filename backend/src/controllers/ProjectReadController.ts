import { Response } from 'express';
import { ProjectReadService } from '../services/ProjectReadService';
import { cachedPublicProject } from '../services/publicProjectCache';
import { asyncHandler } from '../middleware/errorHandler';
import { isAdmin } from '../access/checks';
import { AuthenticatedRequest } from '../types';
import { PublicContributionFilter } from '../types/projects';

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/** Query already checked by publicContributionQuery. */
function contributionFilter(q: AuthenticatedRequest['query']): PublicContributionFilter {
  const stage = str(q.stageId);
  return {
    stageId: stage ? parseInt(stage, 10) : undefined,
    page: parseInt(str(q.page) ?? '1', 10),
    limit: parseInt(str(q.limit) ?? '20', 10),
  };
}

export class ProjectReadController {
  private service = new ProjectReadService();

  /** Only the admin sees archived projects, and only when asking for them with ?archived=true. */
  adminList = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const includeArchived = isAdmin(req.user!) && req.query.archived === 'true';
    res.json({ success: true, data: await this.service.adminList(includeArchived) });
  });

  adminDetail = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.adminDetail(parseInt(String(req.params.id), 10), isAdmin(req.user!));
    res.json({ success: true, data });
  });

  memberList = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.memberList() });
  });

  memberBySlug = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.memberBySlug(String(req.params.slug), req.user!.id);
    res.json({ success: true, data });
  });

  publicBySlug = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const slug = String(req.params.slug);
    const data = await cachedPublicProject(slug, () => this.service.publicBySlug(slug));
    res.set('Cache-Control', 'public, max-age=30');
    res.json({ success: true, data });
  });

  publicContributions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.publicContributions(String(req.params.slug), contributionFilter(req.query));
    res.set('Cache-Control', 'public, max-age=30');
    res.json({ success: true, data });
  });

  memberContributions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.memberContributions(String(req.params.slug), contributionFilter(req.query)) });
  });
}
