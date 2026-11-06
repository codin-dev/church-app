import { api } from './api';
import type { ApiResponse } from '@/types';
import type { TemplateField } from '@/components/ui/RichTextEditor';
import { API_BASE } from './apiBase';

// Mirrors backend/src/services/LetterTypeService.ts and LetterService.ts. Keep the names identical.

/** M and F: the men's and women's text; N: the neutral text, for institutions */
export type LetterVariant = 'M' | 'F' | 'N';
export type LetterState = 'draft' | 'issued' | 'cancelled';

export interface LetterType {
  id: number;
  name: string;
  title: string;
  bodyMale: string;
  bodyFemale: string;
  bodyNeutral: string | null;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
  isActive: boolean;
  /** Seen and used only by pastors and, read-only, by the users they allow */
  isConfidential: boolean;
  /** Letters made from this type, drafts included; a type with letters can only be deactivated */
  letterCount: number;
}

export type LetterTypeInput = Omit<LetterType, 'id' | 'letterCount'>;

export interface LetterTypePreview {
  bodyHtml: string;
  churchName: string;
  churchAddress: string;
  pastorName: string;
  secretaryName: string;
}

export interface Letter {
  id: number;
  letterTypeId: number;
  letterTypeName: string;
  state: LetterState;
  memberId: number | null;
  recipientName: string;
  recipientAddress: string;
  variant: LetterVariant;
  title: string;
  bodyHtml: string;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
  /** "Nr. 148 din 27.10.2026", once issued */
  letterNumber: string | null;
  registryEntryId: number | null;
  replacesLetterId: number | null;
  replacedById: number | null;
  isConfidential: boolean;
  issuedAt: string | null;
  createdAt: string;
}

/** Church header and signatories a letter is printed with */
export interface LetterHeader {
  churchName: string;
  churchAddress: string;
  pastorName: string;
  secretaryName: string;
}

export type LetterWithHeader = Letter & { header: LetterHeader };

export interface NewLetterInput {
  letterTypeId: number;
  memberId?: number | null;
  recipientName?: string;
  recipientAddress?: string;
  variant?: LetterVariant;
}

export type LetterDraftPatch = Partial<Pick<Letter, 'recipientName' | 'recipientAddress' | 'variant' | 'title' | 'bodyHtml'>>;

export interface LetterFilter {
  year?: number;
  letterTypeId?: number;
  state?: LetterState;
}

/** Downloads a PDF the API serves only to a signed-in user. */
async function downloadPdf(path: string, filename: string): Promise<void> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || 'Scrisoarea nu a putut fi descărcată');
  }
  const url = window.URL.createObjectURL(await response.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

/** `scrisoare_Nr_148_din_27_10_2026.pdf` */
export const letterFileName = (letter: Pick<Letter, 'id' | 'letterNumber'>) =>
  `scrisoare_${(letter.letterNumber ?? String(letter.id)).replace(/[^0-9A-Za-z]+/g, '_')}.pdf`;

/** full: a pastor; none: everyone else on the Scrisori page, the admin included */
export type ConfidentialAccess = 'full' | 'none';

/** A member a pastor gave one confidential letter to; hasAccount: false until they make an account */
export interface ConfidentialReader {
  memberId: number;
  name: string;
  hasAccount: boolean;
  grantedByName: string | null;
  grantedAt: string;
}

/** A pastor and who gave them the role; selfAssigned: they gave it to themselves */
export interface PastorInfo {
  userId: number;
  name: string;
  assignedAt: string | null;
  assignedByName: string | null;
  selfAssigned: boolean;
  /** Given automatically when the account was claimed, because of the member's position */
  givenOnClaim?: boolean;
}

export type AccessChangeAction = 'reader_added' | 'reader_removed' | 'type_marked' | 'type_unmarked';

export interface AccessChange {
  actorName: string | null;
  action: AccessChangeAction;
  targetName: string | null;
  letterTypeName: string | null;
  letterId: number | null;
  letterNumber: string | null;
  at: string;
}

export interface ConfidentialOverview {
  pastors: PastorInfo[];
  history: AccessChange[];
}

export interface LetterRead {
  userName: string | null;
  action: 'opened' | 'downloaded';
  isRecipient: boolean;
  at: string;
}

export const letterApi = {
  // ===== Letter types (Setări → Modele scrisori) =====
  listTypes: (activeOnly = false): Promise<ApiResponse<LetterType[]>> =>
    api.get(`/letter-types${activeOnly ? '?active=true' : ''}`),
  getFields: (): Promise<ApiResponse<TemplateField[]>> => api.get('/letter-types/fields'),
  createType: (input: LetterTypeInput): Promise<ApiResponse<LetterType>> => api.post('/letter-types', input),
  updateType: (id: number, input: LetterTypeInput): Promise<ApiResponse<LetterType>> => api.put(`/letter-types/${id}`, input),
  deleteType: (id: number): Promise<ApiResponse<void>> => api.delete(`/letter-types/${id}`),
  previewType: (bodyHtml: string, variant: LetterVariant): Promise<ApiResponse<LetterTypePreview>> =>
    api.post('/letter-types/preview', { bodyHtml, variant }),

  // ===== Letters (Scrisori) =====
  list: (filter: LetterFilter = {}): Promise<ApiResponse<Letter[]>> => {
    const query = new URLSearchParams();
    Object.entries(filter).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.append(key, String(value));
    });
    const qs = query.toString();
    return api.get(`/letters${qs ? `?${qs}` : ''}`);
  },
  get: (id: number): Promise<ApiResponse<LetterWithHeader>> => api.get(`/letters/${id}`),
  create: (input: NewLetterInput): Promise<ApiResponse<Letter>> => api.post('/letters', input),
  update: (id: number, patch: LetterDraftPatch): Promise<ApiResponse<Letter>> => api.put(`/letters/${id}`, patch),
  remove: (id: number): Promise<ApiResponse<void>> => api.delete(`/letters/${id}`),
  issue: (id: number): Promise<ApiResponse<Letter>> => api.post(`/letters/${id}/issue`, {}),
  reissue: (id: number): Promise<ApiResponse<Letter>> => api.post(`/letters/${id}/reissue`, {}),
  downloadPdf: (letter: Letter): Promise<void> => downloadPdf(`/letters/${letter.id}/pdf`, letterFileName(letter)),

  // ===== Confidential letters =====
  access: (): Promise<ApiResponse<{ confidential: ConfidentialAccess }>> => api.get('/letters/access'),
  accessOverview: (): Promise<ApiResponse<ConfidentialOverview>> => api.get('/letters/confidential-overview'),
  reads: (id: number): Promise<ApiResponse<LetterRead[]>> => api.get(`/letters/${id}/reads`),
  readers: (id: number): Promise<ApiResponse<ConfidentialReader[]>> => api.get(`/letters/${id}/readers`),
  addReader: (id: number, memberId: number): Promise<ApiResponse<void>> => api.post(`/letters/${id}/readers`, { memberId }),
  removeReader: (id: number, memberId: number): Promise<ApiResponse<void>> =>
    api.delete(`/letters/${id}/readers/${memberId}`),

  // ===== A member's own letters (Documentele mele) =====
  mine: (): Promise<ApiResponse<Letter[]>> => api.get('/letters/mine'),
  downloadMinePdf: (letter: Letter): Promise<void> => downloadPdf(`/letters/mine/${letter.id}/pdf`, letterFileName(letter)),
  // Confidential letters a pastor gave to this member
  shared: (): Promise<ApiResponse<Letter[]>> => api.get('/letters/shared'),
  downloadSharedPdf: (letter: Letter): Promise<void> => downloadPdf(`/letters/shared/${letter.id}/pdf`, letterFileName(letter)),
};
