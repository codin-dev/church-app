export type RegistryDirection = 'in' | 'out';
export type RegistryCategory =
  'registration_request' | 'baptism_request' | 'certificate_request' | 'certificate' | 'letter' | 'manual';
export type RegistrySourceType = Exclude<RegistryCategory, 'manual'>;

export interface AllocateInput {
  direction: RegistryDirection;
  category: RegistryCategory;
  subject: string;
  counterparty?: string | null;
  sourceType?: RegistrySourceType;
  sourceId?: number;
  linkedEntryId?: number;
  createdBy: number | null;
}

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
  /** The source request was rejected; read live from the request, never stored here. */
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

/** Numbers of a year as the closing note counts them: legacy imports apart from the registry's own. */
export interface RegistryYearSummary {
  startNumber: number;
  nextNumber: number;
  usedCount: number;
  cancelledCount: number;
  legacyCount: number;
}
