import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));

const refuse = vi.hoisted(() => ({ on: true }));
vi.mock('../assertChurchNamed', async importOriginal => {
  const original = await importOriginal<typeof import('../assertChurchNamed')>();
  return { ...original, assertChurchNamed: vi.fn(async (...args: Parameters<typeof original.assertChurchNamed>) => {
    if (refuse.on) throw new (await import('../../utils/errors')).ValidationError(original.CHURCH_NAME_REQUIRED_MESSAGE);
    return original.assertChurchNamed(...args);
  }) };
});

import { CHURCH_NAME_REQUIRED_MESSAGE } from '../assertChurchNamed';
import { LetterService } from '../LetterService';
import { CertificateIssueService } from '../CertificateIssueService';
import { CertificateReissueService } from '../CertificateReissueService';

describe('documents need a church name', () => {
  it('documents are refused while the church name is empty, with a Romanian message', async () => {
    refuse.on = true;
    expect(CHURCH_NAME_REQUIRED_MESSAGE).toBe('Completați numele bisericii în Setări înainte de a emite documente.');
    const letters = new LetterService();
    await expect(letters.issue(1, 1)).rejects.toThrow(CHURCH_NAME_REQUIRED_MESSAGE);
    const certificates = new CertificateIssueService();
    await expect(certificates.approveRequest(1, 1)).rejects.toThrow(CHURCH_NAME_REQUIRED_MESSAGE);
    await expect(certificates.regenerateCertificate(1, 1)).rejects.toThrow(CHURCH_NAME_REQUIRED_MESSAGE);
    await expect(new CertificateReissueService().reissueCertificate(1, 1)).rejects.toThrow(CHURCH_NAME_REQUIRED_MESSAGE);
  });

  it('refuses a missing, empty or blank name and lets a named church through', async () => {
    refuse.on = false;
    const { assertChurchNamed } = await vi.importActual<typeof import('../assertChurchNamed')>('../assertChurchNamed');
    const settings = (church_name?: string) => ({ getSettings: async () => ({ church_name }) });
    for (const name of [undefined, '', '   ']) {
      await expect(assertChurchNamed(settings(name))).rejects.toThrow(CHURCH_NAME_REQUIRED_MESSAGE);
    }
    await expect(assertChurchNamed(settings('Biserica Harului'))).resolves.toBeUndefined();
  });
});
