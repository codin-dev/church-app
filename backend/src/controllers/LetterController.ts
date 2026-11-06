import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { LetterService } from '../services/LetterService';
import { LetterPdfService } from '../services/LetterPdfService';
import { ConfidentialReaderService } from '../services/ConfidentialReaderService';
import type { LetterRow, LetterState } from '../repositories/LetterRepository';
import type { LetterVariant } from '../services/letterText';

const optionalString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** Scrisori: the central list, drafts, issue and re-issue; plus a member's own issued letters. */
export class LetterController {
  private service = new LetterService();
  private pdf = new LetterPdfService();
  private readers = new ConfidentialReaderService();

  /** How far this user may go with confidential letters (letterAccess.ts) */
  private accessOf(req: AuthenticatedRequest) {
    return this.readers.accessFor({ id: req.user!.id, roles: req.user!.roles });
  }

  access = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: { confidential: await this.accessOf(req) } });
  });

  overview = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.readers.overview(req.user!) });
  });

  reads = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.readers.reads(req.user!, Number(req.params.id)) });
  });

  readersOf = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.readers.list(req.user!, Number(req.params.id)) });
  });

  addReader = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.readers.add(req.user!, Number(req.params.id), Number(req.body.memberId));
    res.status(201).json({ success: true });
  });

  removeReader = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.readers.remove(req.user!, Number(req.params.id), Number(req.params.memberId));
    res.json({ success: true });
  });

  list = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.list({
      year: req.query.year ? Number(req.query.year) : undefined,
      letterTypeId: req.query.letterTypeId ? Number(req.query.letterTypeId) : undefined,
      state: optionalString(req.query.state) as LetterState | undefined,
    }, await this.accessOf(req));
    res.json({ success: true, data });
  });

  get = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const [letter, header] = await Promise.all([this.service.getById(Number(req.params.id), await this.accessOf(req)), this.pdf.header()]);
    await this.readers.recordRead({ id: letter.id, is_confidential: letter.isConfidential }, req.user!.id, 'opened');
    res.json({ success: true, data: { ...letter, header } });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.createDraft({
      letterTypeId: Number(req.body.letterTypeId),
      memberId: req.body.memberId ? Number(req.body.memberId) : null,
      recipientName: optionalString(req.body.recipientName),
      recipientAddress: optionalString(req.body.recipientAddress),
      variant: optionalString(req.body.variant) as LetterVariant | undefined,
    }, req.user!.id, await this.accessOf(req));
    res.status(201).json({ success: true, data });
  });

  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.updateDraft(Number(req.params.id), {
      recipientName: optionalString(req.body.recipientName),
      recipientAddress: optionalString(req.body.recipientAddress),
      variant: optionalString(req.body.variant) as LetterVariant | undefined,
      title: optionalString(req.body.title),
      bodyHtml: optionalString(req.body.bodyHtml),
    }, await this.accessOf(req));
    res.json({ success: true, data });
  });

  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.deleteDraft(Number(req.params.id), await this.accessOf(req));
    res.json({ success: true });
  });

  issue = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.issue(Number(req.params.id), req.user!.id, await this.accessOf(req)) });
  });

  reissue = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const letter = await this.service.reissue(id, req.user!.id, await this.accessOf(req));
    await this.readers.copyReaders(id, letter.id);
    res.status(201).json({ success: true, data: letter });
  });

  pdfFile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const letter = await this.service.getRow(Number(req.params.id), await this.accessOf(req));
    await this.readers.recordRead(letter, req.user!.id, 'downloaded');
    this.sendPdf(res, letter);
  });

  mine = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.listMine(req.user!.id) });
  });

  minePdfFile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const letter = await this.service.issuedForUser(req.user!.id, Number(req.params.id));
    await this.readers.recordRead(letter, req.user!.id, 'downloaded', true);
    this.sendPdf(res, letter);
  });

  /** Confidential letters a pastor gave to this account's member, for Documentele mele: no view_letters needed */
  shared = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.listShared(req.user!.id) });
  });

  sharedPdfFile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const letter = await this.service.sharedRow(Number(req.params.id), req.user!.id);
    await this.readers.recordRead(letter, req.user!.id, 'downloaded');
    this.sendPdf(res, letter);
  });

  private sendPdf(res: Response, letter: LetterRow): void {
    const stream = this.pdf.stream(letter);
    const name = `scrisoare_${(letter.letter_number ?? String(letter.id)).replace(/[^0-9A-Za-z]+/g, '_')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    stream.pipe(res);
  }
}
