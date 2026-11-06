import type { PoolClient } from 'pg';
import type { CertificateRequest } from '../repositories/CertificateRepository';
import { RegistryRepository } from '../repositories/RegistryRepository';
import { RegistryService } from './RegistryService';
import { inTransaction } from '../access/transaction';
import { Logger } from '../utils/logger';

/** Registry helpers shared by certificate issue, rejection and re-issue. */

const logger = new Logger('certificateRegistry');

const registryRepository = new RegistryRepository();
const registryService = new RegistryService();

export const CERTIFICATE_TYPES = [
  'membership',
  'transfer',
  'sunday_school',
  'sunday_school_initial',
];

// Type names as they read in a registry subject ("Adeverință confirmare membru · Ion Pop")
export const CERTIFICATE_TYPE_LABELS: Record<string, string> = {
  membership: 'confirmare membru',
  transfer: 'transfer la altă biserică',
  sunday_school: 'școală duminicală (cu note)',
  sunday_school_initial: 'școală duminicală (fără note)',
};

export const GENERATION_FAILED = 'Eroare la generare';
export const ALREADY_PROCESSED = 'Cererea fusese deja procesată';

/** Subject of a certificate's outgoing registry row. */
export function certificateSubject(request: CertificateRequest): string {
  const typeLabel = CERTIFICATE_TYPE_LABELS[request.certificate_type] ?? request.certificate_type;
  return `Adeverință ${typeLabel} · ${request.member_full_name ?? ''}`;
}

/** The request's incoming number; on a retry the existing row is returned. */
export function allocateIncoming(client: PoolClient, request: CertificateRequest, userId: number, now?: Date) {
  return registryRepository.allocate(client, {
    direction: 'in',
    category: 'certificate_request',
    subject: `Cerere adeverință · ${request.member_full_name ?? ''}`,
    sourceType: 'certificate_request',
    sourceId: request.id,
    createdBy: userId,
  }, now);
}

/** Cancels the outgoing number of an issue that failed; the request's incoming number stays valid. */
export async function cancelOutgoingNumber(outgoingId: number, reason: string): Promise<void> {
  try {
    await inTransaction((client) => registryService.cancelSystem(client, [outgoingId], reason));
  } catch (error) {
    logger.error('Failed to cancel registry numbers after a failed certificate issue', error as Error);
  }
}
