import { SetupStateRepository } from './SetupStateRepository';
import { timingSafeEqual } from 'crypto';
import bcrypt from 'bcrypt';
import { SetupClaimRepository } from './SetupClaimRepository';
import { generateSetupCode, hashSetupCode } from './setupCode';
import { AuthService } from '../services/AuthService';
import { inTransaction } from '../access/transaction';
import { StarterTemplateService } from '../services/StarterTemplateService';
import { SettingsService } from '../services/SettingsService';
import { AppError, ValidationError } from '../utils/errors';
import { config } from '../config/env';

export const WRONG_CODE_MESSAGE = 'Codul de configurare nu este corect.';
export const LOCKED_MESSAGE = 'Prea multe încercări. Așteaptă 15 minute și încearcă din nou.';
export const ADMIN_EXISTS_MESSAGE = 'Administratorul a fost deja creat.';
export const EMAIL_TAKEN_MESSAGE = 'Există deja un cont cu această adresă de email.';

// Same cost as backend/scripts/create-admin.ts and AuthService
const BCRYPT_COST = 10;
const NO_HASH = '0'.repeat(64);

/** Constant-time comparison; a missing stored hash still costs one comparison */
const hashMatcher = (code: string) => {
  const given = Buffer.from(hashSetupCode(code), 'hex');
  return (stored: string | null): boolean => {
    const expected = Buffer.from(stored ?? NO_HASH, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  };
};

/** Steps the wizard may not skip: without them the church has no administrator, name, servants or documents */
export const REQUIRED_STEPS: readonly string[] = ['admin', 'church', 'servants', 'documents'];
export const STEP_REQUIRED_MESSAGE = 'Acest pas nu poate fi sărit.';
export const UNKNOWN_STEP_MESSAGE = 'Pas necunoscut.';
export const INCOMPLETE_PREFIX = 'Mai trebuie făcut:';

export interface ClaimInput {
  code: string;
  email: string;
  password: string;
}
export interface ClaimMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export const SETUP_STEPS = ['admin', 'church', 'appearance', 'servants', 'domain', 'email', 'backup', 'documents'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export interface SetupStatus {
  required: boolean;
  adminExists: boolean;
  steps: Partial<Record<SetupStep, 'done' | 'skipped'>>;
  /** Only while the setup is required. True when there is no proxy admin to talk to (Coolify): the domain is set outside the app, so the wizard has no domain step */
  proxyManaged?: boolean;
}

export class SetupService {
  private complete = false;

  constructor(
    private readonly repository = new SetupStateRepository(),
    private readonly claims = new SetupClaimRepository(),
    private readonly templates = new StarterTemplateService(),
    private readonly settings = new SettingsService(),
    /** The bundled proxy's admin address; empty when the proxy is managed elsewhere */
    private readonly proxyAdminUrl: () => string = () => config.proxy.caddyAdminUrl
  ) {}

  /** True once the wizard is finished (or the install had users before it existed); a true answer stays in memory */
  async isComplete(): Promise<boolean> {
    if (this.complete) return true;
    this.complete = (await this.repository.get()).completedAt !== null;
    return this.complete;
  }

  async status(): Promise<SetupStatus> {
    const [state, adminExists] = await Promise.all([this.repository.get(), this.repository.adminExists()]);
    const steps: SetupStatus['steps'] = {};
    for (const step of SETUP_STEPS) if (state.steps[step]) steps[step] = state.steps[step];
    if (adminExists) steps.admin = 'done'; // an admin made by create-admin counts as the admin step
    const required = state.completedAt === null;
    // Status is public: once the setup is complete nothing about its steps is shown
    return { required, adminExists, steps: required ? steps : {}, ...(required ? { proxyManaged: !this.proxyAdminUrl() } : {}) };
  }

  /** A new code that replaces the old one; null when the install is complete or already has an admin. Only the hash is stored */
  async issueCode(): Promise<string | null> {
    if (await this.repository.adminExists()) return null; // the code only opens the creation of the first admin
    const code = generateSetupCode();
    return (await this.repository.replaceCodeHash(hashSetupCode(code))) ? code : null;
  }

  /** At startup: a code only when setup is required and none exists yet; null otherwise */
  async ensureCode(): Promise<string | null> {
    const state = await this.repository.get();
    if (state.completedAt !== null || state.codeHash !== null) return null;
    if (await this.repository.adminExists()) return null; // a restart during the wizard must not print a new code
    const code = generateSetupCode();
    return (await this.repository.setCodeHashIfMissing(hashSetupCode(code))) ? code : null;
  }

  /** True when the code is right. A wrong one counts toward the lock; a locked or closed setup refuses */
  async verifyCode(code: string): Promise<boolean> {
    const verdict = await this.claims.verifyCode(hashMatcher(code));
    if (verdict === 'locked') throw new AppError(429, LOCKED_MESSAGE);
    if (verdict === 'closed') throw new AppError(409, ADMIN_EXISTS_MESSAGE);
    return verdict === 'ok';
  }

  /** Makes the first admin with the one-time code and signs them in like /auth/login does */
  async claimAdmin(input: ClaimInput, metadata: ClaimMetadata = {}) {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    const outcome = await this.claims.claim(hashMatcher(input.code), { email, passwordHash });
    if (outcome === 'locked') throw new AppError(429, LOCKED_MESSAGE);
    if (outcome === 'closed') throw new AppError(409, ADMIN_EXISTS_MESSAGE);
    if (outcome === 'wrong') throw new AppError(403, WRONG_CODE_MESSAGE);
    if (outcome === 'email_taken') throw new AppError(409, EMAIL_TAKEN_MESSAGE);
    return new AuthService().login(email, input.password, metadata);
  }

  /** Marks a step done or skipped; the steps the install cannot do without are never skipped */
  async setStep(step: string, state: 'done' | 'skipped'): Promise<void> {
    if (!(SETUP_STEPS as readonly string[]).includes(step)) throw new AppError(404, UNKNOWN_STEP_MESSAGE);
    if (state === 'skipped' && REQUIRED_STEPS.includes(step)) throw new ValidationError(STEP_REQUIRED_MESSAGE);
    await this.repository.setStep(step, state);
  }

  /** Gives the church the content of a template in one transaction; what an earlier template added stays */
  async applyTemplate(key: string): Promise<void> {
    await inTransaction(async client => {
      await client.query('SELECT 1 FROM setup_state WHERE id = 1 FOR UPDATE');
      await this.templates.apply(key, client);
      await client.query('UPDATE setup_state SET template_key = $1 WHERE id = 1', [key]);
    });
    this.settings.invalidateCache(); // after the commit, so no reader caches the old settings in between
  }

  async acknowledgeLegal(): Promise<void> {
    await this.repository.acknowledgeLegal();
  }

  /** Closes the wizard. Refused, naming what is missing, until the church has a name, a template and the legal confirmation */
  async finish(): Promise<void> {
    await inTransaction(async client => {
      const { rows } = await client.query(
        `SELECT template_key, legal_acknowledged_at, completed_at,
                (SELECT setting_value FROM church_settings WHERE setting_key = 'church_name') AS church_name
         FROM setup_state WHERE id = 1 FOR UPDATE`
      );
      const row = rows[0];
      if (!row) throw new Error('setup_state has no row');
      if (row.completed_at !== null) return;
      const missing: string[] = [];
      if (!(row.church_name ?? '').trim()) missing.push('numele bisericii');
      if (!row.template_key) missing.push('alegerea unui șablon');
      if (!row.legal_acknowledged_at) missing.push('confirmarea legală');
      if (missing.length > 0) throw new ValidationError(`${INCOMPLETE_PREFIX} ${missing.join(', ')}.`);
      await client.query('UPDATE setup_state SET completed_at = NOW(), code_hash = NULL WHERE id = 1');
    });
    this.complete = true; // the gate on this instance opens at once
  }
}
