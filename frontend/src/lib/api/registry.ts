import { api as apiClient } from '../api';
import { API_BASE } from '../apiBase';

// Mirrors backend/src/types/registry.ts. Keep the names identical.
export type RegistryDirection = 'in' | 'out';
export type RegistryCategory =
  'registration_request' | 'baptism_request' | 'certificate_request' | 'certificate' | 'letter' | 'manual';
export type RegistrySourceType = Exclude<RegistryCategory, 'manual'>;

export interface RegistryEntryDto {
  id: number;
  year: number;
  number: number;
  /** yyyy-mm-dd */
  registeredOn: string;
  direction: RegistryDirection;
  category: RegistryCategory;
  subject: string;
  counterparty: string | null;
  sourceType: RegistrySourceType | null;
  sourceId: number | null;
  sourceExists: boolean;
  /** The source request was rejected. */
  sourceRejected: boolean;
  linkedEntryId: number | null;
  linkedNumber: number | null;
  resolvedByNumber: number | null;
  isLegacyImport: boolean;
  createdBy: number | null;
  createdByName: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
}

export interface RegistryYearDto {
  year: number;
  nextNumber: number;
  startNumber: number;
  startConfirmed: boolean;
  closedAt: string | null;
  closedByName: string | null;
  closingNote: string | null;
  usedCount: number;
  cancelledCount: number;
  isCurrent: boolean;
}

export interface RegistryListFilter {
  year: number;
  direction?: RegistryDirection;
  /** true: only cancelled rows; undefined: all rows */
  cancelled?: boolean;
  q?: string;
}

/** Same limits as the backend (RegistryService, registry_entries columns). */
export const REGISTRY_TEXT_LIMITS = { subject: 500, counterparty: 255, cancelReason: 500 } as const;

export interface TakeNumberInput {
  direction: RegistryDirection;
  subject: string;
  counterparty?: string;
}

function required<T>(data: T | undefined, message: string): T {
  if (data === undefined || data === null) throw new Error(message);
  return data;
}

async function serverMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json();
    return typeof body?.message === 'string' && body.message ? body.message : fallback;
  } catch {
    return fallback;
  }
}

export const registryApi = {
  listYears: async (): Promise<RegistryYearDto[]> => {
    const response = await apiClient.get<RegistryYearDto[]>('/registry/years');
    return response.data ?? [];
  },

  list: async (filter: RegistryListFilter): Promise<RegistryEntryDto[]> => {
    const query = new URLSearchParams({ year: String(filter.year) });
    if (filter.direction) query.set('direction', filter.direction);
    if (filter.cancelled) query.set('cancelled', 'true');
    if (filter.q) query.set('q', filter.q);
    const response = await apiClient.get<RegistryEntryDto[]>(`/registry?${query.toString()}`);
    return response.data ?? [];
  },

  /** Rejects with the server's Romanian message (e.g. an empty subject). */
  takeNumber: async (input: TakeNumberInput): Promise<RegistryEntryDto> => {
    const response = await apiClient.post<RegistryEntryDto>('/registry', input);
    return required(response.data, response.message || 'Numărul nu a putut fi cerut.');
  },

  /** Corrects „Pentru ce” and „Către / de la cine” of a manual number; the number itself never changes. */
  updateEntryText: async (id: number, text: { subject: string; counterparty: string | null }): Promise<RegistryEntryDto> => {
    const response = await apiClient.patch<RegistryEntryDto>(`/registry/${id}`, text);
    return required(response.data, response.message || 'Numărul nu a putut fi corectat.');
  },

  cancel: async (id: number, reason: string): Promise<RegistryEntryDto> => {
    const response = await apiClient.post<RegistryEntryDto>(`/registry/${id}/cancel`, { reason });
    return required(response.data, response.message || 'Numărul nu a putut fi anulat.');
  },

  setStartNumber: async (year: number, startNumber: number): Promise<RegistryYearDto> => {
    const response = await apiClient.put<RegistryYearDto>(`/registry/years/${year}/start`, { startNumber });
    return required(response.data, response.message || 'Numărul de pornire nu a putut fi salvat.');
  },

  closeYear: async (year: number): Promise<RegistryYearDto> => {
    const response = await apiClient.post<RegistryYearDto>(`/registry/years/${year}/close`, {});
    return required(response.data, response.message || 'Anul nu a putut fi închis.');
  },

  /**
   * Saves the year's registry as `registru_{year}.pdf`. The JSON client cannot return a blob, so this
   * fetches directly but renews the session once on 401 like the client does, and rejects with the
   * server's message when there is one.
   */
  downloadYearPdf: async (year: number): Promise<void> => {
    const request = (token: string | null) => fetch(`${API_BASE}/registry/years/${year}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const usedToken = localStorage.getItem('accessToken');
    let response = await request(usedToken);
    if (response.status === 401) {
      const renewed = await apiClient.tryRefresh(usedToken);
      if (renewed.status === 'refreshed') response = await request(renewed.accessToken);
    }
    if (!response.ok) throw new Error(await serverMessage(response, 'Registrul nu a putut fi descărcat.'));
    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `registru_${year}.pdf`;
    link.click();
    // Some browsers start the download after click() returns; revoking at once can cancel it.
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  },
};
