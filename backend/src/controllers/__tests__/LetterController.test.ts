import { describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({ getById: vi.fn(), listShared: vi.fn(), sharedRow: vi.fn(), reissue: vi.fn() }));
const pdf = vi.hoisted(() => ({ header: vi.fn(), stream: vi.fn(() => ({ pipe: vi.fn() })) }));
vi.mock('../../services/LetterService', () => ({ LetterService: vi.fn(function LetterService() { return service; }) }));
const readers = vi.hoisted(() => ({ accessFor: vi.fn(async () => 'full'), recordRead: vi.fn(async () => undefined), copyReaders: vi.fn(async () => undefined) }));
vi.mock('../../services/LetterPdfService', () => ({ LetterPdfService: vi.fn(function LetterPdfService() { return pdf; }) }));
vi.mock('../../services/ConfidentialReaderService', () => ({
  ConfidentialReaderService: vi.fn(function ConfidentialReaderService() { return readers; }),
}));

import { LetterController } from '../LetterController';

describe('LetterController.get', () => {
  it('sends the letter with the church header and signatories the paper prints', async () => {
    service.getById.mockResolvedValue({ id: 10, title: 'SCRISOARE' });
    pdf.header.mockResolvedValue({ churchName: 'Harului', churchAddress: 'Localitatea Exemplu', pastorName: 'P', secretaryName: 'S' });
    const res = { json: vi.fn() };
    new LetterController().get({ params: { id: '10' }, user: { id: 1, roles: ['secretary'] } } as never, res as never, vi.fn());
    await new Promise(resolve => setImmediate(resolve));
    expect(service.getById).toHaveBeenCalledWith(10, 'full');
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: { id: 10, title: 'SCRISOARE', header: { churchName: 'Harului', churchAddress: 'Localitatea Exemplu', pastorName: 'P', secretaryName: 'S' } },
    });
  });

  it('writes down who opened a confidential letter', async () => {
    service.getById.mockResolvedValue({ id: 10, title: 'SCRISOARE', isConfidential: true });
    pdf.header.mockResolvedValue({});
    new LetterController().get({ params: { id: '10' }, user: { id: 3, roles: ['secretary'] } } as never, { json: vi.fn() } as never, vi.fn());
    await new Promise(resolve => setImmediate(resolve));
    expect(readers.recordRead).toHaveBeenCalledWith({ id: 10, is_confidential: true }, 3, 'opened');
  });
});

describe('LetterController shared letters', () => {
  it('lists the confidential letters this reader may open', async () => {
    service.listShared.mockResolvedValue([{ id: 7 }]);
    const res = { json: vi.fn() };
    new LetterController().shared({ user: { id: 4, roles: ['member'] } } as never, res as never, vi.fn());
    await new Promise(resolve => setImmediate(resolve));
    expect(service.listShared).toHaveBeenCalledWith(4);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: [{ id: 7 }] });
  });

  it('writes down the download of a shared letter', async () => {
    service.sharedRow.mockResolvedValue({ id: 7, is_confidential: true, letter_number: '12' });
    const res = { setHeader: vi.fn() };
    new LetterController().sharedPdfFile({ params: { id: '7' }, user: { id: 4, roles: ['member'] } } as never, res as never, vi.fn());
    await new Promise(resolve => setImmediate(resolve));
    expect(service.sharedRow).toHaveBeenCalledWith(7, 4);
    expect(readers.recordRead).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }), 4, 'downloaded');
  });
});

describe('LetterController.reissue', () => {
  it('gives the corrected letter the same readers', async () => {
    service.reissue.mockResolvedValue({ id: 12 });
    const res = { status: vi.fn(() => res), json: vi.fn() };
    new LetterController().reissue({ params: { id: '10' }, user: { id: 1, roles: ['pastor'] } } as never, res as never, vi.fn());
    await new Promise(resolve => setImmediate(resolve));
    expect(readers.copyReaders).toHaveBeenCalledWith(10, 12);
  });
});
