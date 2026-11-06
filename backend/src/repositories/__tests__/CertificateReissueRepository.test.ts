import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PoolClient } from 'pg';
import { CertificateReissueRepository } from '../CertificateReissueRepository';

const client = { query: vi.fn() };
const input = { certificateId: 9, certificateNumber: '163', filePath: '/uploads/certificates/new.pdf', registryEntryId: 150 };
const reissue = () => new CertificateReissueRepository().reissue(client as unknown as PoolClient, input);
const sqlAt = (i: number) => String(client.query.mock.calls[i][0]).replace(/\s+/g, ' ');

describe('CertificateReissueRepository.reissue', () => {
  beforeEach(() => vi.clearAllMocks());

  it('locks the certificate, gives it the new number and file, and points the new row at it', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [{ id: 9 }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 9, certificate_number: '163' }] })
      .mockResolvedValueOnce({ rowCount: 1 });

    await expect(reissue()).resolves.toEqual({ outcome: 'reissued', certificate: { id: 9, certificate_number: '163' } });

    expect(sqlAt(0)).toBe('SELECT id FROM certificates WHERE id = $1 FOR UPDATE');
    expect(sqlAt(1)).toContain("source_type = 'certificate' AND source_id = $1 AND cancelled_at IS NULL");
    expect(sqlAt(2)).toBe('UPDATE certificates SET certificate_number = $2, file_path = $3 WHERE id = $1 RETURNING *');
    expect(client.query.mock.calls[2][1]).toEqual([9, '163', '/uploads/certificates/new.pdf']);
    expect(sqlAt(3)).toBe('UPDATE registry_entries SET source_id = $1 WHERE id = $2');
    expect(client.query.mock.calls[3][1]).toEqual([9, 150]);
  });

  it('changes nothing when the certificate already has a live number', async () => {
    client.query.mockResolvedValueOnce({ rows: [{ id: 9 }] }).mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

    await expect(reissue()).resolves.toEqual({ outcome: 'already_reissued' });
    expect(client.query).toHaveBeenCalledTimes(2);
  });

  it('changes nothing when the certificate is gone', async () => {
    client.query.mockResolvedValueOnce({ rows: [] });

    await expect(reissue()).resolves.toEqual({ outcome: 'missing' });
    expect(client.query).toHaveBeenCalledTimes(1);
  });
});
