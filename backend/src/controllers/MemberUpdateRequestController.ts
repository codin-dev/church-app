import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { MemberUpdateRequestTemplateService } from '../services/MemberUpdateRequestTemplateService';
import { MemberUpdateRequestService } from '../services/MemberUpdateRequestService';

/** Data update requests: the texts (Settings) and, from a member's record, the request itself. */
export class MemberUpdateRequestController {
  private templates = new MemberUpdateRequestTemplateService();
  private requests = new MemberUpdateRequestService();

  listTemplates = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.templates.list() });
  });

  saveTemplate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.templates.save(req.params.key, { subject: req.body.subject, body: req.body.body }, req.user!.id);
    res.json({ success: true, message: 'Textul a fost salvat' });
  });

  resetTemplate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.templates.reset(req.params.key, req.user!.id);
    res.json({ success: true, message: 'S-a revenit la textul inițial' });
  });

  previewTemplate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.templates.preview(req.params.key, { subject: req.body.subject, body: req.body.body }) });
  });

  /** What the dialog on the member's record shows: text variant, channels, warnings, preview */
  context = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.requests.context(Number(req.params.id)) });
  });

  send = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.requests.send(Number(req.params.id), req.body.channels, { userId: req.user!.id });
    res.json({ success: true, message: 'Cererea a fost procesată', data });
  });
}
