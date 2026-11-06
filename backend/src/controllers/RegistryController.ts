import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { RegistryService } from '../services/RegistryService';
import { RegistryPdfService } from '../services/RegistryPdfService';
import { AuthenticatedRequest } from '../types';
import type { RegistryDirection, RegistryListFilter } from '../types/registry';
import { registryDateFor } from '../utils/registryDate';

const registryUser = (req: AuthenticatedRequest) => ({
  id: req.user!.id,
  roles: req.user!.roles,
  permissions: req.user!.permissions,
});

export class RegistryController {
  private registryService = new RegistryService();
  private pdfService = new RegistryPdfService(this.registryService);

  listYears = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.registryService.listYears() });
  });

  list = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { year, direction, cancelled, q } = req.query as Record<string, string | undefined>;
    const filter: RegistryListFilter = { year: year ? Number(year) : registryDateFor(new Date()).year };
    if (direction) filter.direction = direction as RegistryDirection;
    if (cancelled) filter.cancelled = cancelled === 'true';
    if (q) filter.q = q;
    res.json({ success: true, data: await this.registryService.list(filter) });
  });

  takeNumber = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { direction, subject, counterparty } = req.body;
    const entry = await this.registryService.takeNumber(registryUser(req), { direction, subject, counterparty });
    res.status(201).json({ success: true, data: entry });
  });

  updateText = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { subject, counterparty } = req.body;
    const entry = await this.registryService.updateText(
      registryUser(req), Number(req.params.id), { subject, counterparty }
    );
    res.json({ success: true, data: entry });
  });

  cancel = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const entry = await this.registryService.cancel(registryUser(req), Number(req.params.id), req.body.reason);
    res.json({ success: true, data: entry });
  });

  setStartNumber = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const year = await this.registryService.setStartNumber(
      registryUser(req), Number(req.params.year), Number(req.body.startNumber)
    );
    res.json({ success: true, data: year });
  });

  closeYear = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const year = await this.registryService.closeYear(registryUser(req), Number(req.params.year));
    res.json({ success: true, data: year });
  });

  downloadYearPdf = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const year = Number(req.params.year);
    const pdf = await this.pdfService.buildYearPdf(year);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="registru_${year}.pdf"`);
    res.send(pdf);
  });
}
