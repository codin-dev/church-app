import type { AdminContributionDto, AdminStageDto, ContributionInput, ContributionKind, ContributionMethod } from '@/lib/api/projects';
import { parseAmountInput, todayInBucharest } from '@/lib/projectFormat';

export type ContributionFormState = {
  kind: ContributionKind;
  amount: string;
  date: string; // YYYY-MM-DD
  stageId: string; // '' = Proiectul în general
  memberId: number | null;
  memberName: string;
  method: ContributionMethod | '';
  description: string;
  envelopeCount: string;
  note: string;
};

export type ContributionFieldName = 'amount' | 'date' | 'member' | 'method' | 'description' | 'envelopeCount' | 'note' | 'stage';
export type ContributionErrors = Partial<Record<ContributionFieldName, string>>;

export const DEFAULT_AGGREGATE_DESCRIPTION = 'Colecta de duminică';

/** Today in the church's time zone (Europe/Bucharest), the same rule the server applies. */
export const localToday = (): string => todayInBucharest();

/** The stage a new contribution defaults to: the first public active stage by position. */
export function currentStageId(stages: AdminStageDto[]): number | null {
  const found = [...stages].sort((a, b) => a.position - b.position).find(s => s.isPublic && s.status === 'active');
  return found?.id ?? null;
}

export function emptyContributionForm(stageId: number | null): ContributionFormState {
  return {
    kind: 'individual', amount: '', date: localToday(), stageId: stageId ? String(stageId) : '',
    memberId: null, memberName: '', method: '', description: '', envelopeCount: '', note: '',
  };
}

export function formFromContribution(c: AdminContributionDto): ContributionFormState {
  return {
    kind: c.kind,
    amount: String(c.amount).replace('.', ','),
    date: c.contributedOn.slice(0, 10),
    stageId: c.stageId ? String(c.stageId) : '',
    memberId: c.memberId,
    memberName: c.memberName ?? '',
    method: c.method ?? '',
    description: c.description ?? '',
    envelopeCount: c.envelopeCount != null ? String(c.envelopeCount) : '',
    note: c.internalNote ?? '',
  };
}

export function validateContribution(f: ContributionFormState): ContributionErrors {
  const errors: ContributionErrors = {};
  const amount = parseAmountInput(f.amount);
  if (amount === null) errors.amount = 'Introdu suma.';
  else if (!(amount > 0) || amount > 10_000_000 ||
     Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) {
    errors.amount = 'Suma trebuie să fie între 0,01 și 10.000.000, cu cel mult 2 zecimale.';
  }
  if (!f.date) errors.date = 'Alege data contribuției.';
  else if (f.date > localToday()) errors.date = 'Data nu poate fi în viitor.';
  if (f.kind === 'individual' && !f.method) errors.method = 'Alege cum a fost dată contribuția.';
  if (f.kind === 'aggregate' && f.envelopeCount.trim() && !/^[1-9]\d{0,4}$|^100000$/.test(f.envelopeCount.trim())) {
    errors.envelopeCount = 'Numărul de plicuri trebuie să fie un număr întreg pozitiv.';
  }
  return errors;
}

export function toContributionInput(f: ContributionFormState): ContributionInput {
  const aggregate = f.kind === 'aggregate';
  return {
    kind: f.kind,
    amount: parseAmountInput(f.amount) ?? 0,
    contributedOn: f.date,
    stageId: f.stageId ? Number(f.stageId) : null,
    memberId: aggregate ? null : f.memberId,
    method: aggregate ? null : (f.method || null),
    description: aggregate ? f.description.trim() || DEFAULT_AGGREGATE_DESCRIPTION : null,
    envelopeCount: aggregate && f.envelopeCount.trim() ? Number(f.envelopeCount.trim()) : null,
    internalNote: f.note.trim() || null,
  };
}

/** The keys of `next` whose value differs from `before` (for the partial PUT). */
export function changedContributionFields(before: ContributionInput, next: ContributionInput): Partial<ContributionInput> {
  const out: Record<string, unknown> = {};
  (Object.keys(next) as (keyof ContributionInput)[]).forEach(k => {
    if (before[k] !== next[k]) out[k] = next[k];
  });
  return out as Partial<ContributionInput>;
}

/** The server reports only the first problem, as text; put it next to the field it is about. */
export function fieldForContributionMessage(message: string): ContributionFieldName | null {
  if (/^Suma/.test(message)) return 'amount';
  if (/^Data/.test(message)) return 'date';
  if (/^Membrul|^Membru/.test(message)) return 'member';
  if (/^Alege cum/.test(message)) return 'method';
  if (/^Descrierea/.test(message)) return 'description';
  if (/plicuri/.test(message)) return 'envelopeCount';
  if (/^Nota/.test(message)) return 'note';
  if (/^Etapa/.test(message)) return 'stage';
  return null;
}
