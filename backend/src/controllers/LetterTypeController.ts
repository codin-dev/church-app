import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { LetterTypeInput, LetterTypeService } from '../services/LetterTypeService';
import { LETTER_FIELDS, LetterVariant } from '../services/letterText';
import { ConfidentialReaderService } from '../services/ConfidentialReaderService';

/** Setări → Modele scrisori: letter types and their templates. */
export class LetterTypeController {
  private service = new LetterTypeService();
  private readers = new ConfidentialReaderService();

  private accessOf(req: AuthenticatedRequest) {
    return this.readers.accessFor({ id: req.user!.id, roles: req.user!.roles });
  }

  list = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.list(req.query.active === 'true', await this.accessOf(req)) });
  });

  fields = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: LETTER_FIELDS });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.status(201).json({ success: true, data: await this.service.create(inputFrom(req.body), req.user!.id, await this.accessOf(req)) });
  });

  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.update(Number(req.params.id), inputFrom(req.body), req.user!.id, await this.accessOf(req)) });
  });

  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.delete(Number(req.params.id), await this.accessOf(req));
    res.json({ success: true });
  });

  preview = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const variant = (req.body.variant ?? 'M') as LetterVariant;
    res.json({ success: true, data: await this.service.preview(req.body.bodyHtml, variant) });
  });
}

function inputFrom(body: Record<string, unknown>): LetterTypeInput {
  return {
    name: String(body.name ?? ''),
    title: String(body.title ?? ''),
    bodyMale: String(body.bodyMale ?? ''),
    bodyFemale: String(body.bodyFemale ?? ''),
    bodyNeutral: typeof body.bodyNeutral === 'string' ? body.bodyNeutral : null,
    signPastor: body.signPastor === true,
    signSecretary: body.signSecretary === true,
    showStamp: body.showStamp !== false,
    isActive: body.isActive !== false,
    isConfidential: body.isConfidential === true,
  };
}
