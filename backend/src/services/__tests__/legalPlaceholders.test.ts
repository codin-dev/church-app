import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { pool } from '../../config/database';
import { LegalDocumentService } from '../LegalDocumentService';
import { NO_EMAIL_FALLBACK, fillLegalPlaceholders } from '../legalPlaceholders';
import { PRIVACY_POLICY_TEXT, TERMS_OF_SERVICE_TEXT } from '../../starterTemplates/legalTexts';
import { displayChurchName } from '../../utils/churchName';

function serviceWith(settings: Record<string, string | null>, content: string) {
  (pool.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [{ id: 1, document_type: 'privacy_policy', version: '1.0', content }] });
  return new LegalDocumentService({ getSetting: async (key: string) => settings[key] ?? null });
}

describe('legal placeholders', () => {
  it('fills the church name and email', () => {
    const text = fillLegalPlaceholders('{{church_name}} - {{church_email}} - {{church_name}}', { churchName: 'Biserica Test', churchEmail: 'a@b.test' });
    expect(text).toBe('Biserica Test - a@b.test - Biserica Test');
  });

  it('says «administratorul bisericii» when the email is missing or blank', () => {
    for (const churchEmail of [null, undefined, '', '   ']) {
      expect(fillLegalPlaceholders('la: {{church_email}}', { churchName: 'X', churchEmail })).toBe(`la: ${NO_EMAIL_FALLBACK}`);
    }
    expect(NO_EMAIL_FALLBACK).toBe('administratorul bisericii');
  });

  it('fills a stored document when it is served, and keeps the stored text', async () => {
    const service = serviceWith({ church_name: 'Biserica Test', church_email: 'contact@test.example' }, PRIVACY_POLICY_TEXT);
    const served = await service.getCurrentDocument('privacy_policy');
    expect(served.content).not.toContain('{{');
    expect(served.content).toContain('Biserica Test');
    expect(served.content).toContain('contact@test.example');
    expect(PRIVACY_POLICY_TEXT).toContain('{{church_email}}');
  });

  it('serves a document with no name or email set without placeholders and without an address', async () => {
    const served = await serviceWith({}, TERMS_OF_SERVICE_TEXT).getDocumentByVersion('terms_of_service', '1.0');
    expect(served.content).not.toContain('{{');
    expect(served.content).not.toContain('@');
    expect(served.content).toContain(NO_EMAIL_FALLBACK);
    expect(served.content).toContain(displayChurchName(null));
  });

  it('leaves an old text without placeholders as it is', async () => {
    const old = 'Scrieți la: privacy@old.example';
    expect((await serviceWith({ church_email: 'x@y.test' }, old).getCurrentDocument('privacy_policy')).content).toBe(old);
  });

  it('legal text carries no third-party address', () => {
    for (const text of [PRIVACY_POLICY_TEXT, TERMS_OF_SERVICE_TEXT]) {
      expect(text).not.toContain('@');
      expect(text.toLowerCase()).not.toContain('biserica.ro');
      expect(text.toLowerCase()).not.toContain('penticostal');
    }
  });
});

describe('displayChurchName', () => {
  it('is the name, or «Biserica» when there is none', () => {
    expect(displayChurchName('  Speranța ')).toBe('Speranța');
    expect(displayChurchName('')).toBe('Biserica');
    expect(displayChurchName(null)).toBe('Biserica');
    expect(displayChurchName(undefined)).toBe('Biserica');
  });
});
