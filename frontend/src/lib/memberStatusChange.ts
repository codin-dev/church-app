// What the status dialog offers and checks. Pure (no imports), so node --test can run it.

export type MemberStatusValue = 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual';

export interface StatusChoice {
  value: MemberStatusValue;
  title: string;
  hint: string;
  /** Label of the date field on the details step */
  dateLabel: string;
  needsChurch: boolean;
  needsReason: boolean;
  /** Frequent reasons offered as one tap */
  reasons: string[];
  /** Words of the final button */
  confirmLabel: string;
}

export const STATUS_CHOICES: StatusChoice[] = [
  {
    value: 'transfer', title: 'S-a mutat la altă biserică', hint: 'Transfer. Poți muta și membrii familiei.',
    dateLabel: 'Data transferului', needsChurch: true, needsReason: false, reasons: [], confirmLabel: 'Transferă',
  },
  {
    value: 'deceased', title: 'A trecut la Domnul', hint: 'Decedat. Se trece doar data.',
    dateLabel: 'Data decesului', needsChurch: false, needsReason: false, reasons: [], confirmLabel: 'Confirmă',
  },
  {
    value: 'excluded', title: 'Exclus (disciplinar)', hint: 'Hotărâre a bisericii.',
    dateLabel: 'Data hotărârii', needsChurch: false, needsReason: true, reasons: ['Hotărârea adunării'], confirmLabel: 'Confirmă',
  },
  {
    value: 'manual', title: 'Nu mai participă / alt motiv', hint: 'Inactiv, fără transfer.',
    dateLabel: 'De când', needsChurch: false, needsReason: true,
    reasons: ['Nu mai participă', 'S-a mutat, fără transfer', 'La cererea lui'], confirmLabel: 'Confirmă',
  },
];

export const REACTIVATE_CHOICE: StatusChoice = {
  value: 'active', title: 'Reactivează membrul', hint: 'Revine ca membru activ. Contul blocat la plecare se deblochează.',
  dateLabel: 'Data revenirii', needsChurch: false, needsReason: false, reasons: [], confirmLabel: 'Reactivează',
};

export const STATUS_LABELS: Record<MemberStatusValue, string> = {
  active: 'Activ', transfer: 'Transferat', excluded: 'Exclus', deceased: 'Decedat', manual: 'Inactiv',
};

export function choiceFor(status: MemberStatusValue): StatusChoice {
  return status === 'active' ? REACTIVATE_CHOICE : STATUS_CHOICES.find(c => c.value === status)!;
}

/** The statuses offered to a member: an active one can leave, a former one can come back or have the details fixed */
export function choicesFor(current: MemberStatusValue): StatusChoice[] {
  return current === 'active' ? STATUS_CHOICES : [REACTIVATE_CHOICE, ...STATUS_CHOICES];
}

export interface StatusForm {
  status: MemberStatusValue | null;
  effectiveDate: string;
  transferToChurch: string;
  reason: string;
  notes: string;
  familyMemberIds: number[];
}

export function emptyForm(today: string): StatusForm {
  return { status: null, effectiveDate: today, transferToChurch: '', reason: '', notes: '', familyMemberIds: [] };
}

/** The first problem of the details step, in words for the person, or null */
export function detailsError(form: StatusForm, today: string): string | null {
  if (!form.status) return 'Alegeți una din variante.';
  const choice = choiceFor(form.status);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.effectiveDate)) return 'Alegeți data.';
  if (form.effectiveDate > today) return 'Data nu poate fi în viitor.';
  if (choice.needsChurch && !form.transferToChurch.trim()) return 'Scrieți biserica la care merge.';
  if (choice.needsReason && !form.reason.trim()) return 'Alegeți sau scrieți un motiv.';
  return null;
}

/** The body sent to POST /members/:id/status */
export function statusPayload(form: StatusForm) {
  const choice = choiceFor(form.status!);
  return {
    status: form.status!,
    effectiveDate: form.effectiveDate,
    reason: form.reason.trim() || null,
    transferToChurch: choice.needsChurch ? form.transferToChurch.trim() : null,
    notes: form.notes.trim() || null,
    ...(form.status === 'transfer' ? { familyMemberIds: form.familyMemberIds } : {}),
  };
}

/** "2026-12-03" (or an ISO timestamp) → "03.12.2026" */
export function formatDay(value: string | null | undefined): string {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (m && value.length === 10) return `${m[3]}.${m[2]}.${m[1]}`;
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

/**
 * The calendar day of a date the API sent, as YYYY-MM-DD. A bare day is kept; a timestamp is read in the
 * browser's zone, as formatDay does, so the day does not depend on the zone the server runs in.
 */
export function calendarDay(value: string | null | undefined): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
