import { Response } from 'express';
import { pool } from '../config/database';
import { inTransaction } from '../access/transaction';
import { asyncHandler } from '../middleware/errorHandler';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { AuthService } from '../services/AuthService';
import { RECOVERY_KIT_FINGERPRINT_KEY } from '../services/settingsKeys';
import { currentVapidKeys, type VapidKeys } from '../services/vapidKeys';
import { buildRecoveryKit, recoveryKitFingerprint } from '../setup/recoveryKit';
import { AuthenticatedRequest } from '../types';
import { ValidationError } from '../utils/errors';

const WRONG_PASSWORD = 'wrong_password';

export interface RecoveryKitSources {
  env: () => NodeJS.ProcessEnv;
  vapid: () => VapidKeys | null;
  now: () => Date;
}

const DEFAULT_SOURCES: RecoveryKitSources = { env: () => process.env, vapid: currentVapidKeys, now: () => new Date() };

/** The recovery kit download and whether the last one downloaded still matches the secrets. Never logs a value. */
export class RecoveryKitController {
  private readonly auth = new AuthService();
  private readonly audit = new AccessAuditRepository();

  constructor(private readonly sources: RecoveryKitSources = DEFAULT_SOURCES) {}

  download = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) throw new ValidationError('Scrieți parola contului.');
    if (!(await this.auth.passwordMatches(req.user!.id, password))) {
      // `code` tells the browser the session is fine, so it does not renew it and send the password again
      res.status(401).json({ success: false, code: WRONG_PASSWORD, message: 'Parola nu este corectă. Încercați din nou.' });
      return;
    }

    const kit = buildRecoveryKit(this.sources.env(), this.sources.vapid(), this.sources.now());
    await inTransaction(async client => {
      await client.query(
        `INSERT INTO church_settings (setting_key, setting_value, updated_by) VALUES ($1, $2, $3)
         ON CONFLICT (setting_key) DO UPDATE SET setting_value = $2, updated_by = $3, updated_at = CURRENT_TIMESTAMP`,
        [RECOVERY_KIT_FINGERPRINT_KEY, kit.fingerprint, req.user!.id]
      );
      await this.audit.insert(client, { actorUserId: req.user!.id, action: 'recovery_kit_downloaded' });
    });

    res.set({
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${kit.fileName}"`,
      'Cache-Control': 'no-store',
    });
    res.send(kit.content);
  });

  status = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const { rows } = await pool.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [RECOVERY_KIT_FINGERPRINT_KEY]);
    const stored: string | undefined = rows[0]?.setting_value;
    const upToDate = Boolean(stored) && stored === recoveryKitFingerprint(this.sources.env(), this.sources.vapid());
    res.json({ success: true, data: { upToDate } });
  });
}
