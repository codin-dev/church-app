import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { LetterTypeService } from '../LetterTypeService';
import type { LetterTypeRepository, LetterTypeRow } from '../../repositories/LetterTypeRepository';
import type { ConfidentialLogRepository } from '../../repositories/ConfidentialLogRepository';

const ROW: LetterTypeRow = {
  id: 4, name: 'Scrisoare de informare', title: 'SCRISOARE', body_male: '<p>frate</p>', body_female: '<p>soră</p>',
  body_neutral: null, sign_pastor: true, sign_secretary: true, show_stamp: true, is_active: true, letter_count: 0,
  is_confidential: false,
};

const INPUT = {
  name: 'Invitație', title: 'INVITAȚIE', bodyMale: '<p>frate</p>', bodyFemale: '<p>soră</p>', bodyNeutral: null,
  signPastor: true, signSecretary: false, showStamp: true, isActive: true, isConfidential: false,
};

function makeRepository() {
  return {
    list: vi.fn(async () => [ROW]),
    findById: vi.fn(async () => ROW),
    create: vi.fn(async (_values: unknown, _userId: number) => ROW),
    update: vi.fn(async () => ROW),
    delete: vi.fn(async () => undefined),
  };
}

describe('LetterTypeService', () => {
  let repository: ReturnType<typeof makeRepository>;
  let service: LetterTypeService;
  let log: { recordAccessChange: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    repository = makeRepository();
    log = { recordAccessChange: vi.fn(async () => undefined) };
    service = new LetterTypeService(repository as unknown as LetterTypeRepository, log as unknown as ConfidentialLogRepository);
  });

  it('refuses to delete a type that has letters', async () => {
    repository.findById.mockResolvedValue({ ...ROW, letter_count: 2 });
    await expect(service.delete(4)).rejects.toThrow('Tipul are scrisori emise sau ciorne. Îl puteți dezactiva.');
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it('deletes a type without letters', async () => {
    await service.delete(4);
    expect(repository.delete).toHaveBeenCalledWith(4);
  });

  it('strips scripts from the texts it stores', async () => {
    await service.create({ ...INPUT, bodyMale: '<p>frate</p><script>alert(1)</script>' }, 1);
    const stored = repository.create.mock.calls[0][0] as { bodyMale: string };
    expect(stored.bodyMale).toBe('<p>frate</p>');
  });

  it('stores a blank neutral text as none', async () => {
    await service.create({ ...INPUT, bodyNeutral: '<p></p>' }, 1);
    const stored = repository.create.mock.calls[0][0] as { bodyNeutral: string | null };
    expect(stored.bodyNeutral).toBeNull();
  });

  it('explains a duplicate name in Romanian', async () => {
    repository.create.mockRejectedValue(Object.assign(new Error('duplicate'), { code: '23505' }));
    await expect(service.create(INPUT, 1)).rejects.toThrow('Există deja un tip de scrisoare cu acest nume');
  });

  it('refuses a type no one signs', async () => {
    await expect(service.create({ ...INPUT, signPastor: false, signSecretary: false }, 1))
      .rejects.toThrow('Alegeți cel puțin o semnătură');
  });
  describe('confidential types', () => {
    const SECRET = { ...ROW, is_confidential: true };

    it('lists them only to pastors', async () => {
      await service.list(false, 'none');
      expect(repository.list).toHaveBeenLastCalledWith(false, false);
      await service.list(true, 'full');
      expect(repository.list).toHaveBeenLastCalledWith(true, true);
    });

    it('hides one from the admin or secretary when changing or deleting it', async () => {
      repository.findById.mockResolvedValue(SECRET);
      await expect(service.update(4, INPUT, 1, 'none')).rejects.toThrow('Tipul de scrisoare nu a fost găsit');
      await expect(service.delete(4, 'none')).rejects.toThrow('Tipul de scrisoare nu a fost găsit');
      expect(repository.update).not.toHaveBeenCalled();
      expect(repository.delete).not.toHaveBeenCalled();
    });

    it('lets only a pastor mark a type confidential', async () => {
      await expect(service.create({ ...INPUT, isConfidential: true }, 1, 'none')).rejects.toThrow('Doar pastorii');
      await service.create({ ...INPUT, isConfidential: true }, 1, 'full');
      expect(repository.create.mock.calls[0][0]).toMatchObject({ isConfidential: true });
    });
  });

  it('writes down when a pastor makes a type confidential or ordinary again', async () => {
    await service.update(4, { ...INPUT, isConfidential: true }, 1, 'full');
    expect(log.recordAccessChange).toHaveBeenLastCalledWith(1, 'type_marked', { letterTypeId: 4 });
    repository.findById.mockResolvedValue({ ...ROW, is_confidential: true });
    await service.update(4, { ...INPUT, isConfidential: false }, 1, 'full');
    expect(log.recordAccessChange).toHaveBeenLastCalledWith(1, 'type_unmarked', { letterTypeId: 4 });
  });

  it('writes nothing when the confidential mark does not change', async () => {
    await service.update(4, INPUT, 1, 'full');
    expect(log.recordAccessChange).not.toHaveBeenCalled();
  });
});
