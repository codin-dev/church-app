import { Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { isAdmin as hasAdminRole } from '../access/checks';
import { AuthenticatedRequest } from '../types';
import { SetupLeaderService } from './SetupLeaderService';
import { BackupRunService } from './BackupRunService';
import { DomainService } from './DomainService';
import { SetupService } from './SetupService';

export class SetupController {
  constructor(
    private readonly setup = new SetupService(),
    private readonly leader = new SetupLeaderService(),
    private readonly domain = new DomainService(),
    private readonly backup = new BackupRunService()
  ) {}

  /** Public: only what the wizard needs to pick its step */
  status = asyncHandler(async (_req: Request, res: Response) => {
    const { required, adminExists, steps, proxyManaged } = await this.setup.status();
    res.json({ success: true, data: proxyManaged === undefined ? { required, adminExists, steps } : { required, adminExists, steps, proxyManaged } });
  });

  verifyCode = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, data: { valid: await this.setup.verifyCode(req.body.code) } });
  });

  createAdmin = asyncHandler(async (req: Request, res: Response) => {
    const { code, email, password } = req.body;
    const ipAddress = req.ip ?? 'unknown';
    const result = await this.setup.claimAdmin({ code, email, password }, { ipAddress, userAgent: req.headers['user-agent'] });
    res.json({ success: true, data: result });
  });

  setStep = asyncHandler(async (req: Request, res: Response) => {
    await this.setup.setStep(String(req.params.step), req.body.state);
    res.json({ success: true, data: await this.setup.status() });
  });

  applyTemplate = asyncHandler(async (req: Request, res: Response) => {
    await this.setup.applyTemplate(req.body.key);
    res.json({ success: true, data: { key: req.body.key } });
  });

  createLeader = asyncHandler(async (req: Request, res: Response) => {
    const user = (req as AuthenticatedRequest).user!;
    const { firstName, lastName, gender, birthDate, isAdmin } = req.body;
    const data = await this.leader.createLeader(
      { firstName, lastName, gender, birthDate, isAdmin },
      { id: user.id, roles: user.roles, isAdmin: hasAdminRole(user) }
    );
    res.status(201).json({ success: true, data });
  });

  checkDomain = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, data: await this.domain.check(req.body.domain) });
  });

  runBackup = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, data: await this.backup.run() });
  });

  applyDomain = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, data: await this.domain.apply(req.body.domain) });
  });

  acknowledgeLegal = asyncHandler(async (_req: Request, res: Response) => {
    await this.setup.acknowledgeLegal();
    res.json({ success: true, data: { acknowledged: true } });
  });

  complete = asyncHandler(async (_req: Request, res: Response) => {
    await this.setup.finish();
    res.json({ success: true, data: { required: false } });
  });
}
