import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));

import { LetterService, LetterServiceDeps } from '../LetterService';
import type { LetterRow } from '../../repositories/LetterRepository';
import type { LetterTypeRow } from '../../repositories/LetterTypeRepository';
import { MISSING_VALUE } from '../certificateText';

const TYPE: LetterTypeRow = {
  id: 1, name: 'Scrisoare de informare', title: 'SCRISOARE DE INFORMARE',
  body_male: '<p>Dragă frate <span data-field="nume">Nume</span>, <span data-field="adresa">Adresa</span></p>',
  body_female: '<p>Dragă soră <span data-field="nume">Nume</span>, <span data-field="adresa">Adresa</span></p>',
  body_neutral: null, sign_pastor: true, sign_secretary: true, show_stamp: true, is_active: true, letter_count: 0,
  is_confidential: false,
};

const MEMBER = {
  id: 7, full_name: 'Ionescu Maria', gender: 'F', birth_date: null, member_since: null, baptism_date: null,
  address_street: 'Str. Florilor', address_street_no: '2', address_block_no: null, address_stairway: null,
  address_floor: null, address_appartment_no: null, address_city: 'Localitatea Exemplu',
};

const DRAFT: LetterRow = {
  id: 10, letter_type_id: 1, letter_type_name: 'Scrisoare de informare', status: 'draft', member_id: 7,
  recipient_name: 'Ionescu Maria', recipient_address: 'Localitatea Exemplu', recipient_variant: 'F', title: 'SCRISOARE',
  body_html: '<p>Dragă soră Ionescu Maria</p>', sign_pastor: true, sign_secretary: true, show_stamp: true,
  replaces_letter_id: null, registry_entry_id: null, registry_cancelled_at: null, letter_number: null,
  file_path: null, issued_at: null, created_at: new Date('2026-10-27T10:00:00Z'), updated_at: new Date(),
  replaced_by_id: null, is_confidential: false,
};

const SECRET = { ...DRAFT, is_confidential: true };

const MINUTES = 60 * 1000;

const ENTRY = { id: 55, number: 148, registeredOn: '2026-10-27' };

function makeDeps() {
  const client = { query: vi.fn() };
  const repository = {
    findMember: vi.fn(async () => MEMBER),
    insert: vi.fn(async (_values: unknown) => 10),
    findById: vi.fn(async () => DRAFT),
    lockForIssue: vi.fn(async () => DRAFT),
    setRegistryEntry: vi.fn(async () => undefined),
    markIssued: vi.fn(async () => undefined),
    updateDraft: vi.fn(async () => true),
    deleteDraft: vi.fn(async () => true),
    list: vi.fn(async () => [DRAFT]),
    listForMember: vi.fn(async () => []),
    memberIdForUser: vi.fn(async () => 7 as number | null),
    listSharedWith: vi.fn(async (): Promise<typeof DRAFT[]> => []),
    isSharedWith: vi.fn(async () => true),
  };
  const deps = {
    repository,
    getType: vi.fn(async () => TYPE),
    churchInfo: vi.fn(async () => ({ churchName: 'Biserica Harului', churchAddress: 'Localitatea Exemplu' })),
    assertNamed: vi.fn(async () => undefined),
    allocate: vi.fn(async () => ENTRY),
    cancelNumber: vi.fn(async () => undefined),
    generatePdf: vi.fn(async () => '/uploads/letters/letter_10.pdf'),
    transaction: vi.fn(async <T>(work: (c: never) => Promise<T>) => work(client as never)),
  };
  return deps;
}

describe('LetterService', () => {
  let deps: ReturnType<typeof makeDeps>;
  let service: LetterService;

  beforeEach(() => {
    deps = makeDeps();
    service = new LetterService(deps as unknown as LetterServiceDeps);
  });

  describe('createDraft', () => {
    it('fills a member\'s name, address and variant from the record', async () => {
      await service.createDraft({ letterTypeId: 1, memberId: 7 }, 1);
      const values = deps.repository.insert.mock.calls[0][0] as Record<string, unknown>;
      expect(values).toMatchObject({
        memberId: 7, recipientName: 'Ionescu Maria', recipientAddress: 'Str. Florilor nr. 2\nLocalitatea Exemplu', recipientVariant: 'F',
      });
      expect(values.bodyHtml).toContain('Dragă soră Ionescu Maria');
      expect(values.bodyHtml).toContain('Str. Florilor nr. 2');
    });

    it('refuses an inactive type', async () => {
      deps.getType.mockResolvedValue({ ...TYPE, is_active: false });
      await expect(service.createDraft({ letterTypeId: 1, memberId: 7 }, 1))
        .rejects.toThrow('Tipul de scrisoare nu mai este folosit');
    });

    it('shows a missing address of an outside recipient as a gap', async () => {
      await service.createDraft({ letterTypeId: 1, recipientName: 'Primăria Localitatea Exemplu', variant: 'N' }, 1);
      const values = deps.repository.insert.mock.calls[0][0] as Record<string, unknown>;
      expect(values.bodyHtml).toContain(MISSING_VALUE);
      expect(values.memberId).toBeNull();
    });
  });

  it('refuses to edit an issued letter', async () => {
    deps.repository.findById.mockResolvedValue({ ...DRAFT, status: 'issued' });
    await expect(service.updateDraft(10, { bodyHtml: '<p>x</p>' }))
      .rejects.toThrow('Scrisoarea a fost emisă și nu mai poate fi modificată');
  });

  it('refuses to edit a draft while it is being issued', async () => {
    deps.repository.updateDraft.mockResolvedValue(false);
    await expect(service.updateDraft(10, { bodyHtml: '<p>x</p>' })).rejects.toThrow('Scrisoarea se emite acum');
  });

  it('explains why a draft holding a number cannot be deleted', async () => {
    deps.repository.deleteDraft.mockResolvedValue(false);
    await expect(service.deleteDraft(10)).rejects.toThrow('Scrisoarea are un număr din registru');
  });

  describe('issue', () => {
    it('refuses a letter with no recipient address', async () => {
      deps.repository.lockForIssue.mockResolvedValue({ ...DRAFT, recipient_address: '  ' });
      await expect(service.issue(10, 1)).rejects.toThrow('Completați câmpurile lipsă înainte de emitere');
      expect(deps.allocate).not.toHaveBeenCalled();
    });

    it('takes a new number when the number held by a stuck issue was cancelled', async () => {
      deps.repository.lockForIssue.mockResolvedValue({
        ...DRAFT, registry_entry_id: 54, registry_cancelled_at: new Date(), updated_at: new Date(Date.now() - 60 * MINUTES),
      });
      await service.issue(10, 1);
      expect(deps.allocate).toHaveBeenCalled();
      expect(deps.repository.markIssued).toHaveBeenCalled();
    });

    it('finishes an issue that stopped halfway, minutes ago', async () => {
      deps.repository.lockForIssue.mockResolvedValue({
        ...DRAFT, registry_entry_id: 55, updated_at: new Date(Date.now() - 10 * MINUTES),
      });
      await service.issue(10, 1);
      expect(deps.repository.markIssued).toHaveBeenCalled();
    });

    it('refuses a text with missing fields', async () => {
      deps.repository.lockForIssue.mockResolvedValue({ ...DRAFT, body_html: `<p>${MISSING_VALUE}</p>` });
      await expect(service.issue(10, 1)).rejects.toThrow('Completați câmpurile lipsă înainte de emitere');
      expect(deps.allocate).not.toHaveBeenCalled();
    });

    it('refuses an issued letter without taking a number', async () => {
      deps.repository.lockForIssue.mockResolvedValue({ ...DRAFT, status: 'issued' });
      await expect(service.issue(10, 1)).rejects.toThrow('Scrisoarea a fost deja emisă');
      expect(deps.allocate).not.toHaveBeenCalled();
    });

    it('refuses a letter already being issued (double click)', async () => {
      deps.repository.lockForIssue.mockResolvedValue({ ...DRAFT, registry_entry_id: 55 });
      await expect(service.issue(10, 1)).rejects.toThrow('Scrisoarea se emite deja');
      expect(deps.allocate).not.toHaveBeenCalled();
    });

    it('takes an outgoing letter number for this letter', async () => {
      await service.issue(10, 1);
      expect(deps.allocate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
        direction: 'out', category: 'letter', sourceType: 'letter', sourceId: 10,
        subject: 'Scrisoare de informare · Ionescu Maria', counterparty: 'Ionescu Maria',
      }));
      expect(deps.repository.markIssued).toHaveBeenCalledWith(10, expect.objectContaining({
        letterNumber: 'Nr. 148 din 27.10.2026', filePath: '/uploads/letters/letter_10.pdf', issuedBy: 1,
      }));
    });

    it('cancels the number and keeps the draft when the PDF fails', async () => {
      deps.generatePdf.mockRejectedValue(new Error('chrome crashed'));
      await expect(service.issue(10, 1)).rejects.toThrow('chrome crashed');
      expect(deps.cancelNumber).toHaveBeenCalledWith(55, 'Eroare la generare');
      expect(deps.repository.setRegistryEntry).toHaveBeenLastCalledWith(expect.anything(), 10, null);
      expect(deps.repository.markIssued).not.toHaveBeenCalled();
    });
  });

  describe('reissue', () => {
    it('refuses a second replacement for the same cancelled letter', async () => {
      deps.repository.findById.mockResolvedValue({
        ...DRAFT, status: 'issued', registry_entry_id: 55, registry_cancelled_at: new Date(), replaced_by_id: 12,
      });
      await expect(service.reissue(10, 1)).rejects.toThrow('Scrisoarea are deja o înlocuire');
      expect(deps.repository.insert).not.toHaveBeenCalled();
    });

    it('refuses while the number is still valid', async () => {
      deps.repository.findById.mockResolvedValue({ ...DRAFT, status: 'issued', registry_entry_id: 55 });
      await expect(service.reissue(10, 1)).rejects.toThrow('Anulați mai întâi numărul din registru');
    });

    it('starts a new draft that replaces the cancelled letter', async () => {
      deps.repository.findById.mockResolvedValue({
        ...DRAFT, status: 'issued', registry_entry_id: 55, registry_cancelled_at: new Date(),
      });
      await service.reissue(10, 1);
      const values = deps.repository.insert.mock.calls[0][0] as Record<string, unknown>;
      expect(values).toMatchObject({ replacesLetterId: 10, bodyHtml: DRAFT.body_html, recipientName: 'Ionescu Maria' });
    });
  });

  describe('a member\'s own letters', () => {
    const ISSUED = { ...DRAFT, status: 'issued' as const, registry_entry_id: 55, file_path: '/uploads/letters/a.pdf' };

    it('gives a member their issued letter', async () => {
      deps.repository.findById.mockResolvedValue(ISSUED);
      await expect(service.issuedForUser(3, 10)).resolves.toMatchObject({ id: 10 });
    });

    it('hides another member\'s letter', async () => {
      deps.repository.findById.mockResolvedValue({ ...ISSUED, member_id: 8 });
      await expect(service.issuedForUser(3, 10)).rejects.toThrow('Scrisoarea nu a fost găsită');
    });

    it('hides the member\'s own draft', async () => {
      deps.repository.findById.mockResolvedValue(DRAFT);
      await expect(service.issuedForUser(3, 10)).rejects.toThrow('Scrisoarea nu a fost găsită');
    });

    it('hides everything from an account with no member', async () => {
      deps.repository.memberIdForUser.mockResolvedValue(null);
      deps.repository.findById.mockResolvedValue({ ...ISSUED, member_id: null });
      await expect(service.issuedForUser(3, 10)).rejects.toThrow('Scrisoarea nu a fost găsită');
      await expect(service.listMine(3)).resolves.toEqual([]);
    });
  });
  describe('confidential letters', () => {
    it('hides them from the list of anyone but the pastors', async () => {
      await service.list({}, 'none');
      expect(deps.repository.list).toHaveBeenCalledWith(expect.objectContaining({ includeConfidential: false }));
      await service.list({}, 'full');
      expect(deps.repository.list).toHaveBeenLastCalledWith(expect.objectContaining({ includeConfidential: true }));
    });

    it('answers "not found" to the admin or secretary', async () => {
      deps.repository.findById.mockResolvedValue(SECRET);
      await expect(service.getById(10, 'none')).rejects.toThrow('Scrisoarea nu a fost găsită');
      await expect(service.getRow(10, 'none')).rejects.toThrow('Scrisoarea nu a fost găsită');
    });

    it('lets only a pastor start one', async () => {
      deps.getType.mockResolvedValue({ ...TYPE, is_confidential: true });
      await expect(service.createDraft({ letterTypeId: 1, memberId: 7 }, 1, 'none'))
        .rejects.toThrow('Tipul de scrisoare nu a fost găsit');
      await service.createDraft({ letterTypeId: 1, memberId: 7 }, 1, 'full');
      expect(deps.repository.insert).toHaveBeenCalled();
    });

    it('lets only a pastor issue one, and keeps its details out of the registry', async () => {
      deps.repository.lockForIssue.mockResolvedValue(SECRET);
      await expect(service.issue(10, 1, 'none')).rejects.toThrow('Scrisoarea nu a fost găsită');
      expect(deps.allocate).not.toHaveBeenCalled();
      await service.issue(10, 1, 'full');
      expect(deps.allocate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
        subject: 'Scrisoare confidențială', counterparty: null,
      }));
    });

    it('lets only a pastor re-issue one', async () => {
      deps.repository.findById.mockResolvedValue({ ...SECRET, status: 'issued', registry_cancelled_at: new Date() });
      await expect(service.reissue(10, 1, 'none')).rejects.toThrow('Scrisoarea nu a fost găsită');
    });
  });
  describe('letters shared with a reader', () => {
    const ISSUED_SECRET = { ...SECRET, status: 'issued' as const, registry_entry_id: 55 };

    it('lists the letters a pastor gave to the member of this account', async () => {
      deps.repository.listSharedWith.mockResolvedValue([ISSUED_SECRET]);
      await expect(service.listShared(6)).resolves.toMatchObject([{ id: 10 }]);
      expect(deps.repository.listSharedWith).toHaveBeenCalledWith(6);
    });

    it('gives a reader an issued confidential letter given to them', async () => {
      deps.repository.findById.mockResolvedValue(ISSUED_SECRET);
      await expect(service.sharedRow(10, 6)).resolves.toMatchObject({ id: 10 });
      expect(deps.repository.isSharedWith).toHaveBeenCalledWith(10, 6);
    });

    it('hides a letter not given to them, a draft and an ordinary letter', async () => {
      deps.repository.findById.mockResolvedValue(ISSUED_SECRET);
      deps.repository.isSharedWith.mockResolvedValueOnce(false);
      await expect(service.sharedRow(10, 6)).rejects.toThrow('Scrisoarea nu a fost găsită');
      deps.repository.findById.mockResolvedValue(SECRET);
      await expect(service.sharedRow(10, 6)).rejects.toThrow('Scrisoarea nu a fost găsită');
      deps.repository.findById.mockResolvedValue({ ...ISSUED_SECRET, is_confidential: false });
      await expect(service.sharedRow(10, 6)).rejects.toThrow('Scrisoarea nu a fost găsită');
    });
  });
});
