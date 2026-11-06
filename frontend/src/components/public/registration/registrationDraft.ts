import type { RegistrationForm } from './registrationForm.ts';

/**
 * A draft of the registration form kept in sessionStorage only (this tab, gone when it closes), so the reload the
 * server asks for after a changed list of commitments does not lose what was typed. It is cleared after a
 * successful submit.
 */
export const DRAFT_KEY = 'registration-draft-v1';

/**
 * What is never stored: the ticks. The server refuses a changed list with «bifați din nou», so a tick must be
 * made again on what is on screen, and consent is never restored from storage. The form has no signature and no
 * national ID today; a field like that must be added here before it is added to the form.
 */
export const NEVER_STORED = ['commitmentsAccepted', 'commitmentsSeen', 'consentAccepted'] as const;

type Draft = Partial<RegistrationForm>;

/** The form as it is written to storage, without the fields that are never stored */
export function draftOf(form: RegistrationForm): Draft {
  const draft: Record<string, unknown> = { ...form };
  for (const field of NEVER_STORED) delete draft[field];
  return draft as Draft;
}

/** The saved draft laid over `base`; only fields `base` has, of the same kind, and never the ones never stored */
export function applyDraft(raw: string | null, base: RegistrationForm): RegistrationForm {
  if (!raw) return base;
  let saved: unknown;
  try { saved = JSON.parse(raw); } catch { return base; }
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return base;
  const merged: Record<string, unknown> = { ...base };
  const never = new Set<string>(NEVER_STORED);
  for (const [field, value] of Object.entries(saved as Record<string, unknown>)) {
    if (never.has(field) || !(field in base)) continue;
    const current = (base as unknown as Record<string, unknown>)[field];
    if (Array.isArray(current) ? Array.isArray(value) : typeof value === typeof current) merged[field] = value;
  }
  return merged as unknown as RegistrationForm;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Storage can be missing or throw (private window, blocked site data): the form then simply has no draft */
const guarded = <T>(work: () => T, fallback: T): T => { try { return work(); } catch { return fallback; } };

export const loadDraft = (store: Store | null, base: RegistrationForm): RegistrationForm =>
  store ? guarded(() => applyDraft(store.getItem(DRAFT_KEY), base), base) : base;

export function saveDraft(store: Store | null, form: RegistrationForm, empty: RegistrationForm): void {
  if (!store) return;
  const same = JSON.stringify(draftOf(form)) === JSON.stringify(draftOf(empty));
  guarded(() => (same ? store.removeItem(DRAFT_KEY) : store.setItem(DRAFT_KEY, JSON.stringify(draftOf(form)))), undefined);
}

export const clearDraft = (store: Store | null): void => {
  if (store) guarded(() => store.removeItem(DRAFT_KEY), undefined);
};

/** sessionStorage, or null where the browser does not give it */
export const draftStore = (): Store | null => guarded(() => (typeof window === 'undefined' ? null : window.sessionStorage), null);
