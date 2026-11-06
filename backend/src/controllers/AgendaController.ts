import { Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { AgendaCategory } from '../repositories/AgendaRepository';
import { AgendaEventInput, AgendaService } from '../services/AgendaService';

/** Agenda pastorilor: the pastors' shared calendar and its phone-calendar link. */
export class AgendaController {
  private service = new AgendaService();

  list = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.list(String(req.query.from), String(req.query.to)) });
  });

  people = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.people() });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.status(201).json({ success: true, data: await this.service.create(inputFrom(req.body), { id: req.user!.id }) });
  });

  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.update(Number(req.params.id), inputFrom(req.body), { id: req.user!.id }) });
  });

  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.delete(Number(req.params.id), { id: req.user!.id });
    res.json({ success: true });
  });

  feedToken = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const token = await this.service.feedToken(req.user!.id, req.body?.renew === true);
    res.json({ success: true, data: { token } });
  });

  /** Public: the phone calendar calls it with the secret link, without signing in. */
  feed = asyncHandler(async (req: Request, res: Response) => {
    const ics = await this.service.feed(req.params.token);
    if (ics === null) {
      res.status(404).type('text/plain').send('Link invalid');
      return;
    }
    res.set('Cache-Control', 'private, max-age=300');
    res.type('text/calendar; charset=utf-8').send(ics);
  });
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function inputFrom(body: Record<string, unknown>): AgendaEventInput {
  const startTime = textOrNull(body.startTime);
  return {
    title: String(body.title ?? '').trim(),
    category: (body.category ?? 'other') as AgendaCategory,
    eventDate: String(body.eventDate),
    startTime,
    // An end without a start means nothing
    endTime: startTime ? textOrNull(body.endTime) : null,
    location: textOrNull(body.location),
    notes: textOrNull(body.notes),
    responsibleUserId: typeof body.responsibleUserId === 'number' ? body.responsibleUserId : null,
  };
}
