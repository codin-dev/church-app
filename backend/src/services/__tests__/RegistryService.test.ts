import { beforeEach, describe, expect, it, vi } from 'vitest';

const { repo, client } = vi.hoisted(() => ({
  client: { query: vi.fn() },
  repo: {
    allocate: vi.fn(), findById: vi.fn(), getYear: vi.fn(), list: vi.fn(), listYears: vi.fn(),
    cancel: vi.fn(), updateText: vi.fn(), closeYear: vi.fn(), setStartNumber: vi.fn(),
    maxLegacyNumber: vi.fn(), lockYear: vi.fn(), countNonLegacy: vi.fn(), userDisplayName: vi.fn(),
    yearSummary: vi.fn(),
  },
}));

vi.mock('../../repositories/RegistryRepository', () => ({
  RegistryRepository: class { constructor() { return repo; } },
}));
vi.mock('../../access/transaction', () => ({
  inTransaction: (work: (c: unknown) => unknown) => work(client),
}));

import { RegistryService, closingNote } from '../RegistryService';
import { registryDateFor } from '../../utils/registryDate';

const MANAGE = 'manage_document_registry';
const TAKE = 'take_registry_numbers';
const owner = { id: 7, roles: [] as string[], permissions: [] as string[] };
const other = { id: 8, roles: [] as string[], permissions: [] as string[] };
const CANCEL = 'cancel_registry_numbers';
const secretary = { id: 9, roles: ['secretary'], permissions: [MANAGE, CANCEL] };
const seniorPastor = { id: 10, roles: ['pastor', 'senior_pastor'], permissions: [TAKE, CANCEL] };
const pastor = { id: 7, roles: ['pastor'], permissions: [TAKE] };
const entry = (over: Record<string, unknown> = {}) => ({
  id: 1, year: 2026, number: 12, category: 'manual', createdBy: 7, cancelledAt: null, ...over,
});
const yearDto = (over: Record<string, unknown> = {}) => ({
  year: 2025, nextNumber: 31, startNumber: 1, usedCount: 30, cancelledCount: 2, closedAt: null, ...over,
});
const currentYear = registryDateFor(new Date()).year;
const summary = (over: Record<string, unknown> = {}) => ({
  startNumber: 1, nextNumber: 31, usedCount: 30, cancelledCount: 2, legacyCount: 0, ...over,
});
/** The set_config call that names the actor, as setAuditActor sends it. */
const actorCall = (userId: number) => [expect.stringContaining("set_config('app.actor_user_id'"), [String(userId), 'registry']];
const firstCall = (m: { mock: { invocationCallOrder: number[] } }) => m.mock.invocationCallOrder[0];

describe('RegistryService', () => {
  const service = new RegistryService();
  beforeEach(() => {
    vi.resetAllMocks();
    repo.getYear.mockResolvedValue(yearDto({ year: currentYear }));
    repo.cancel.mockImplementation(async (_c, id) => entry({ id, cancelledAt: 'x' }));
    repo.updateText.mockImplementation(async (_c, id, t) => entry({ id, ...t }));
    repo.lockYear.mockResolvedValue({ closed: false });
    repo.allocate.mockImplementation(async (_c, input) => entry(input));
    repo.closeYear.mockResolvedValue(true);
    repo.yearSummary.mockResolvedValue(summary());
  });

  describe('takeNumber', () => {
    it('requires a subject', async () => {
      await expect(service.takeNumber(owner, { direction: 'in', subject: '   ' }))
        .rejects.toThrow('Scrie pentru ce e numărul.');
    });
    it('rejects a subject over 500 characters', async () => {
      await expect(service.takeNumber(owner, { direction: 'in', subject: 'a'.repeat(501) })).rejects.toThrow('500');
    });
    it('rejects a counterparty over 255 characters', async () => {
      await expect(service.takeNumber(owner, { direction: 'in', subject: 'x', counterparty: 'a'.repeat(256) }))
        .rejects.toThrow('255');
    });
    it('allocates a manual entry with trimmed text', async () => {
      await service.takeNumber(owner, { direction: 'out', subject: '  Adresă ', counterparty: '   ' });
      expect(repo.allocate).toHaveBeenCalledWith(client, {
        direction: 'out', category: 'manual', subject: 'Adresă', counterparty: null, createdBy: 7,
      });
    });
    it('names the user as the audit actor before allocating', async () => {
      await service.takeNumber(owner, { direction: 'out', subject: 'Adresă' });
      expect(client.query).toHaveBeenCalledWith(...actorCall(7));
      expect(firstCall(client.query)).toBeLessThan(firstCall(repo.allocate));
    });
  });

  describe('cancel', () => {
    it('requires a reason', async () => {
      repo.findById.mockResolvedValue(entry());
      await expect(service.cancel(secretary, 1, '  ')).rejects.toThrow('Scrie motivul anulării.');
    });
    it('rejects a reason over 500 characters', async () => {
      repo.findById.mockResolvedValue(entry());
      await expect(service.cancel(secretary, 1, 'a'.repeat(501))).rejects.toThrow('500');
    });
    it('throws not found for an unknown entry', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.cancel(secretary, 1, 'greșit')).rejects.toThrow('nu a fost găsit');
    });
    it('rejects an already cancelled entry', async () => {
      repo.findById.mockResolvedValue(entry({ cancelledAt: '2026-01-01' }));
      await expect(service.cancel(secretary, 1, 'greșit')).rejects.toThrow('Numărul 12 este deja anulat.');
    });
    it('rejects a closed year, checked under the year lock in the write transaction', async () => {
      repo.findById.mockResolvedValue(entry({ year: 2025 }));
      repo.lockYear.mockResolvedValue({ closed: true });
      await expect(service.cancel(secretary, 1, 'greșit')).rejects.toThrow('Anul 2025 este închis.');
      expect(repo.lockYear).toHaveBeenCalledWith(client, 2025);
      expect(repo.cancel).not.toHaveBeenCalled();
    });
    it('names the user as the audit actor, then locks the year, then cancels', async () => {
      repo.findById.mockResolvedValue(entry());
      await service.cancel(secretary, 1, 'greșit');
      expect(client.query).toHaveBeenCalledWith(...actorCall(9));
      expect(firstCall(client.query)).toBeLessThan(firstCall(repo.lockYear));
      expect(firstCall(repo.lockYear)).toBeLessThan(firstCall(repo.cancel));
    });
    it('refuses a pastor who may ask for numbers, even on a number they asked for', async () => {
      repo.findById.mockResolvedValue(entry({ createdBy: pastor.id }));
      await expect(service.cancel(pastor, 1, 'greșit')).rejects.toThrow('Nu ai dreptul să anulezi numere.');
      expect(repo.cancel).not.toHaveBeenCalled();
    });
    it('refuses managing the registry without the cancel permission', async () => {
      repo.findById.mockResolvedValue(entry());
      await expect(service.cancel({ ...other, permissions: [MANAGE] }, 1, 'greșit'))
        .rejects.toThrow('Nu ai dreptul să anulezi numere.');
    });
    it('secretary can cancel a manual number someone else asked for', async () => {
      repo.findById.mockResolvedValue(entry());
      await service.cancel(secretary, 1, ' greșit ');
      expect(repo.cancel).toHaveBeenCalledWith(client, 1, 9, 'greșit');
    });
    it('secretary can cancel an automatic number', async () => {
      repo.findById.mockResolvedValue(entry({ category: 'certificate', createdBy: null }));
      await service.cancel(secretary, 1, 'greșit');
      expect(repo.cancel).toHaveBeenCalledWith(client, 1, 9, 'greșit');
    });
    it('senior pastor can cancel a number', async () => {
      repo.findById.mockResolvedValue(entry());
      await service.cancel(seniorPastor, 1, 'greșit');
      expect(repo.cancel).toHaveBeenCalledWith(client, 1, 10, 'greșit');
    });
    it('admin role can cancel without the explicit permission', async () => {
      repo.findById.mockResolvedValue(entry({ category: 'certificate', createdBy: null }));
      await service.cancel({ id: 1, roles: ['admin'], permissions: [] }, 1, 'greșit');
      expect(repo.cancel).toHaveBeenCalledWith(client, 1, 1, 'greșit');
    });
  });

  describe('updateText', () => {
    it('allows only manual entries', async () => {
      repo.findById.mockResolvedValue(entry({ category: 'certificate' }));
      await expect(service.updateText(secretary, 1, { subject: 'x' })).rejects.toThrow('manual');
    });
    it('requires a subject', async () => {
      repo.findById.mockResolvedValue(entry());
      await expect(service.updateText(owner, 1, { subject: ' ' })).rejects.toThrow('Scrie pentru ce e numărul.');
    });
    it("forbids editing someone else's entry", async () => {
      repo.findById.mockResolvedValue(entry());
      await expect(service.updateText(other, 1, { subject: 'x' }))
        .rejects.toThrow('Poți modifica doar numerele cerute de tine.');
    });
    it('rejects a closed year, checked under the year lock in the write transaction', async () => {
      repo.findById.mockResolvedValue(entry({ year: 2025 }));
      repo.lockYear.mockResolvedValue({ closed: true });
      await expect(service.updateText(owner, 1, { subject: 'x' })).rejects.toThrow('Anul 2025 este închis.');
      expect(repo.lockYear).toHaveBeenCalledWith(client, 2025);
      expect(repo.updateText).not.toHaveBeenCalled();
    });
    it('reports a number cancelled meanwhile', async () => {
      repo.findById.mockResolvedValue(entry());
      repo.updateText.mockResolvedValue(null);
      await expect(service.updateText(owner, 1, { subject: 'x' })).rejects.toThrow('Numărul 12 este deja anulat.');
    });
    it('lets the secretary correct a number someone else took', async () => {
      repo.findById.mockResolvedValue(entry({ createdBy: 7 }));
      await service.updateText(secretary, 1, { subject: 'Corectat' });
      expect(repo.updateText).toHaveBeenCalledWith(client, 1, { subject: 'Corectat', counterparty: null });
    });
    it('names the user as the audit actor, then locks the year, then saves', async () => {
      repo.findById.mockResolvedValue(entry());
      await service.updateText(owner, 1, { subject: 'Nou' });
      expect(client.query).toHaveBeenCalledWith(...actorCall(7));
      expect(firstCall(client.query)).toBeLessThan(firstCall(repo.lockYear));
      expect(firstCall(repo.lockYear)).toBeLessThan(firstCall(repo.updateText));
    });
    it('rejects a cancelled entry', async () => {
      repo.findById.mockResolvedValue(entry({ cancelledAt: 'x' }));
      await expect(service.updateText(owner, 1, { subject: 'x' })).rejects.toThrow('Numărul 12 este deja anulat.');
    });
    it('saves trimmed text', async () => {
      repo.findById.mockResolvedValue(entry());
      await service.updateText(owner, 1, { subject: ' Nou ', counterparty: ' ' });
      expect(repo.updateText).toHaveBeenCalledWith(client, 1, { subject: 'Nou', counterparty: null });
    });
  });

  describe('closeYear', () => {
    it('refuses the current year', async () => {
      await expect(service.closeYear(secretary, currentYear)).rejects.toThrow('Doar anii încheiați se pot închide.');
    });
    it('refuses an already closed year', async () => {
      repo.lockYear.mockResolvedValue({ closed: true });
      await expect(service.closeYear(secretary, 2025)).rejects.toThrow('Anul 2025 este închis.');
      expect(repo.closeYear).not.toHaveBeenCalled();
    });
    it('refuses when another close won the race', async () => {
      repo.closeYear.mockResolvedValue(false);
      await expect(service.closeYear(secretary, 2025)).rejects.toThrow('Anul 2025 este închis.');
    });
    it('refuses an unknown year', async () => {
      repo.lockYear.mockResolvedValue(null);
      await expect(service.closeYear(secretary, 2025)).rejects.toThrow('Anul nu există în registru.');
    });
    it('counts and closes under the year lock, in one transaction attributed to the user', async () => {
      repo.getYear.mockResolvedValue(yearDto());
      repo.userDisplayName.mockResolvedValue('Ana Popescu');
      await service.closeYear(secretary, 2025);
      expect(client.query).toHaveBeenCalledWith(...actorCall(9));
      expect(repo.lockYear).toHaveBeenCalledWith(client, 2025);
      expect(repo.yearSummary).toHaveBeenCalledWith(client, 2025);
      expect(firstCall(client.query)).toBeLessThan(firstCall(repo.lockYear));
      expect(firstCall(repo.lockYear)).toBeLessThan(firstCall(repo.yearSummary));
      expect(firstCall(repo.yearSummary)).toBeLessThan(firstCall(repo.closeYear));
      const [c, year, userId, note] = repo.closeYear.mock.calls[0];
      expect([c, year, userId]).toEqual([client, 2025, 9]);
      expect(note).toMatch(
        /^Registrul conține 30 numere, de la 1 la 30, dintre care 2 anulate\. Închis la \d{2}\.\d{2}\.\d{4} de Ana Popescu\.$/
      );
    });
  });

  describe('closingNote', () => {
    const at = new Date('2027-01-05T10:00:00Z');
    it('counts only registry numbers and names the imported ones apart', () => {
      expect(closingNote(summary({ startNumber: 58, nextNumber: 61, usedCount: 3, cancelledCount: 1, legacyCount: 2 }), 'Ana', at))
        .toBe('Registrul conține 3 numere, de la 58 la 60, dintre care 1 anulate. '
          + 'În plus, 2 numere de adeverințe date înainte de registru au fost preluate. Închis la 05.01.2027 de Ana.');
    });
    it('says so when no number was given', () => {
      expect(closingNote(summary({ startNumber: 1, nextNumber: 1, usedCount: 0, cancelledCount: 0 }), 'Ana', at))
        .toBe('Registrul nu conține numere. Închis la 05.01.2027 de Ana.');
    });
    it('leaves out an unknown name', () => {
      expect(closingNote(summary(), '', at)).toMatch(/Închis la 05\.01\.2027\.$/);
    });
  });

  describe('setStartNumber', () => {
    it('refuses once numbers were given', async () => {
      repo.countNonLegacy.mockResolvedValue(3);
      await expect(service.setStartNumber(secretary, 2026, 50))
        .rejects.toThrow('Numărul de pornire nu mai poate fi schimbat: s-au dat deja numere.');
    });
    it('requires a number above the legacy maximum', async () => {
      repo.countNonLegacy.mockResolvedValue(0);
      repo.maxLegacyNumber.mockResolvedValue(40);
      await expect(service.setStartNumber(secretary, 2026, 40))
        .rejects.toThrow('Numărul de pornire trebuie să fie mai mare decât 40.');
    });
    it('requires at least 1', async () => {
      repo.countNonLegacy.mockResolvedValue(0);
      repo.maxLegacyNumber.mockResolvedValue(0);
      await expect(service.setStartNumber(secretary, 2026, 0))
        .rejects.toThrow('Numărul de pornire trebuie să fie mai mare decât 0.');
    });
    it('rejects a closed year', async () => {
      repo.lockYear.mockResolvedValue({ closed: true });
      await expect(service.setStartNumber(secretary, 2026, 5)).rejects.toThrow('Anul 2026 este închis.');
    });
    it('locks the year row before checking and updating, all on the transaction client', async () => {
      repo.countNonLegacy.mockResolvedValue(0);
      repo.maxLegacyNumber.mockResolvedValue(0);
      await service.setStartNumber(secretary, 2026, 5);
      expect(repo.lockYear).toHaveBeenCalledWith(client, 2026);
      expect(repo.countNonLegacy).toHaveBeenCalledWith(2026, client);
      expect(repo.maxLegacyNumber).toHaveBeenCalledWith(2026, client);
      const order = (m: { mock: { invocationCallOrder: number[] } }) => m.mock.invocationCallOrder[0];
      expect(order(repo.lockYear)).toBeLessThan(order(repo.countNonLegacy));
      expect(order(repo.lockYear)).toBeLessThan(order(repo.maxLegacyNumber));
      expect(order(repo.countNonLegacy)).toBeLessThan(order(repo.setStartNumber));
      expect(order(repo.maxLegacyNumber)).toBeLessThan(order(repo.setStartNumber));
    });
    it('rejects an unknown year', async () => {
      repo.lockYear.mockResolvedValue(null);
      await expect(service.setStartNumber(secretary, 2026, 5)).rejects.toThrow('Anul nu există în registru.');
    });
    it('sets the start number', async () => {
      repo.countNonLegacy.mockResolvedValue(0);
      repo.maxLegacyNumber.mockResolvedValue(40);
      await service.setStartNumber(secretary, 2026, 41);
      expect(repo.setStartNumber).toHaveBeenCalledWith(client, 2026, 41, 9);
      expect(client.query).toHaveBeenCalledWith(...actorCall(9));
      expect(firstCall(client.query)).toBeLessThan(firstCall(repo.lockYear));
    });
  });

  describe('cancelSystem', () => {
    it('cancels each id without a user', async () => {
      await service.cancelSystem(client as never, [1, 2], 'Cererea a fost ștearsă');
      expect(repo.cancel).toHaveBeenCalledWith(client, 1, null, 'Cererea a fost ștearsă');
      expect(repo.cancel).toHaveBeenCalledWith(client, 2, null, 'Cererea a fost ștearsă');
    });
  });
});
