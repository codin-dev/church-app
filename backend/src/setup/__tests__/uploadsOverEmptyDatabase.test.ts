import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UPLOADS_OVER_EMPTY_DATABASE_MESSAGE, warnIfUploadsOverEmptyDatabase } from '../uploadsOverEmptyDatabase';

const status = (required: boolean, adminExists: boolean) => ({ status: async () => ({ required, adminExists, steps: {} }) });

describe('the startup warning about uploads over an empty database', () => {
  let dir: string;
  const logger = { warn: vi.fn() };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'chapp-uploads-'));
    logger.warn.mockReset();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('warns when the wizard is still needed and the uploads already hold files', async () => {
    mkdirSync(join(dir, 'branding'));
    writeFileSync(join(dir, 'branding', 'logo.png'), 'LOGO');
    expect(await warnIfUploadsOverEmptyDatabase(status(true, false), dir, logger)).toBe(true);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toBe(UPLOADS_OVER_EMPTY_DATABASE_MESSAGE);
    expect(UPLOADS_OVER_EMPTY_DATABASE_MESSAGE).toMatch(/instanță existentă/);
    expect(UPLOADS_OVER_EMPTY_DATABASE_MESSAGE).toMatch(/bază de date goală/);
    // uploads is a project-scoped volume: another project name gets empty uploads too, so it is never the cause
    expect(UPLOADS_OVER_EMPTY_DATABASE_MESSAGE).not.toMatch(/nume de proiect/);
  });

  it('stays quiet on a new install: no files, only the empty folders the app makes itself', async () => {
    mkdirSync(join(dir, 'imports'));
    mkdirSync(join(dir, 'exports', 'deep'), { recursive: true });
    expect(await warnIfUploadsOverEmptyDatabase(status(true, false), dir, logger)).toBe(false);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('stays quiet once the wizard has an admin (a logo uploaded during the wizard) or is complete', async () => {
    writeFileSync(join(dir, 'logo.png'), 'LOGO');
    expect(await warnIfUploadsOverEmptyDatabase(status(true, true), dir, logger)).toBe(false);
    expect(await warnIfUploadsOverEmptyDatabase(status(false, true), dir, logger)).toBe(false);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('never stops the start: a missing folder or a failed read gives no warning and no error', async () => {
    expect(await warnIfUploadsOverEmptyDatabase(status(true, false), join(dir, 'missing'), logger)).toBe(false);
    const broken = { status: async () => { throw new Error('database gone'); } };
    expect(await warnIfUploadsOverEmptyDatabase(broken, dir, logger)).toBe(false);
  });
});
