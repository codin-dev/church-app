import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PoolClient } from 'pg';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('../../config/database', () => ({
  pool: { query },
}));

import { CertificateRepository } from '../CertificateRepository';

const request = { id: 42, status: 'issued' };
const certificate = { id: 9, request_id: 42 };
const client = { query: vi.fn() };
const input = {
  id: 42, approvedBy: 7, confirmPublicApplicant: true, notes: '{"childName":"Maria"}',
  filePath: '/cert.pdf', certificateNumber: '15', registryEntryId: 101,
};

describe('CertificateRepository.issueRequest', () => {
  const repository = new CertificateRepository();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks the request issued, inserts the certificate and links its registry row', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [request] })
      .mockResolvedValueOnce({ rows: [certificate] })
      .mockResolvedValueOnce({ rowCount: 1 });

    await expect(repository.issueRequest(client as unknown as PoolClient, input))
      .resolves.toEqual({ request, certificate });

    expect(client.query.mock.calls[0][0]).toContain("SET status = 'issued'");
    expect(client.query.mock.calls[0][0]).toContain("AND status = 'pending'");
    expect(client.query.mock.calls[1][0]).toContain('INSERT INTO certificates');
    expect(client.query.mock.calls[1][1]).toEqual([42, '/cert.pdf', '15', 7]);
    // The outgoing registry row (registryEntryId) is the one pointed at the new certificate
    expect(client.query.mock.calls[2][0]).toContain('UPDATE registry_entries SET source_id = $1 WHERE id = $2');
    expect(client.query.mock.calls[2][1]).toEqual([certificate.id, input.registryEntryId]);
  });

  it('does not create a certificate when the request is no longer pending', async () => {
    client.query.mockResolvedValueOnce({ rows: [] });

    await expect(repository.issueRequest(client as unknown as PoolClient, input)).resolves.toBeNull();

    expect(client.query).toHaveBeenCalledTimes(1);
  });
});

describe('CertificateRepository.rejectRequest', () => {
  const repository = new CertificateRepository();

  it('runs on the given transaction client', async () => {
    vi.clearAllMocks();
    client.query.mockResolvedValueOnce({ rows: [request] });

    await repository.rejectRequest(42, 7, 'Motiv', client as unknown as PoolClient);

    expect(client.query.mock.calls[0][1]).toEqual([7, 'Motiv', 42]);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('CertificateRepository.getNextRegistryNumber', () => {
  const repository = new CertificateRepository();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads next_number of the year', async () => {
    query.mockResolvedValueOnce({ rows: [{ next_number: 148 }] });

    await expect(repository.getNextRegistryNumber(2026)).resolves.toBe(148);

    expect(query.mock.calls[0][0]).toContain('FROM registry_years');
    expect(query.mock.calls[0][1]).toEqual([2026]);
  });

  it('starts at 1 when the year has no row yet', async () => {
    query.mockResolvedValueOnce({ rows: [] });

    await expect(repository.getNextRegistryNumber(2027)).resolves.toBe(1);
  });
});

describe('CertificateRepository.findAllRequestsWithCertificates', () => {
  beforeEach(() => vi.clearAllMocks());

  it('flags a cancelled number only while the certificate has no live one', async () => {
    query.mockResolvedValue({ rows: [] });
    await new CertificateRepository().findAllRequestsWithCertificates();
    const sql = String(query.mock.calls[0][0]).replace(/\s+/g, ' ');
    expect(sql).toContain(
      "(EXISTS ( SELECT 1 FROM registry_entries re WHERE re.source_type = 'certificate' AND re.source_id = c.id AND re.cancelled_at IS NOT NULL ) "
      + "AND NOT EXISTS ( SELECT 1 FROM registry_entries re WHERE re.source_type = 'certificate' AND re.source_id = c.id AND re.cancelled_at IS NULL )) "
      + 'AS certificate_registry_cancelled'
    );
  });
});
