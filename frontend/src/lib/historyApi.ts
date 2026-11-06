import { api } from './api';
import { ApiResponse } from '@/types';

// Mirrors backend/src/audit/history.ts — keep the names identical.
export interface FieldChange {
  field: string;
  label: string;
  /** Already in words; null means the field was empty */
  from: string | null;
  to: string | null;
}

export interface HistoryEntry {
  id: number;
  actorName: string | null;
  source: string | null;
  text: string;
  changes: FieldChange[];
  createdAt: string;
}

export interface HistoryPage {
  entries: HistoryEntry[];
  hasMore: boolean;
  /** Pass as `before` to load the next page */
  nextBefore: number | null;
}

export type HistoryRecord = 'members' | 'families' | 'songs' | 'access/roles' | 'access/users';

/** Who changed what on a member's, family's, song's, role's or account's record. Administrators only. */
export const historyApi = {
  get: async (record: HistoryRecord, id: number, before?: number): Promise<ApiResponse<HistoryPage>> => {
    return api.get(`/${record}/${id}/history${before ? `?before=${before}` : ''}`);
  },
};
