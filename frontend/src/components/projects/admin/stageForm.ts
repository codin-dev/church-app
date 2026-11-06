import type { AdminStageDto, DisplayStyle, StageInput, StageStatus, TargetMode } from '@/lib/api/projects';
import { parseAmountInput } from '@/lib/projectFormat';

export type ThresholdRow = { amount: string; label: string };

export type StageFormState = {
  title: string;
  description: string;
  mode: TargetMode;
  targetAmount: string;
  displayStyle: DisplayStyle;
  brickValue: string;
  thresholds: ThresholdRow[];
  autoThresholds: boolean;
  status: StageStatus;
  isPublic: boolean;
};

export type FieldName = 'title' | 'description' | 'targetAmount' | 'brickValue' | 'thresholds';
export type FieldErrors = Partial<Record<FieldName, string>>;

const num = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));

export function emptyForm(): StageFormState {
  return {
    title: '', description: '', mode: 'fixed', targetAmount: '', displayStyle: 'bar', brickValue: '1000',
    thresholds: [], autoThresholds: true, status: 'planned', isPublic: true,
  };
}

export function formFromStage(s: AdminStageDto): StageFormState {
  return {
    title: s.title,
    description: s.description ?? '',
    mode: s.targetMode,
    targetAmount: num(s.targetAmount),
    displayStyle: s.displayStyle,
    brickValue: s.brickValue != null ? num(s.brickValue) : '1000',
    thresholds: s.thresholds.map(t => ({ amount: num(t.amount), label: t.label })),
    autoThresholds: s.autoThresholds,
    status: s.status,
    isPublic: s.isPublic,
  };
}

/** Rows with both fields empty are ignored; the rest are parsed and sorted ascending. */
export function parseThresholds(rows: ThresholdRow[]): { amount: number; label: string }[] {
  return rows
    .filter(r => r.amount.trim() || r.label.trim())
    .map(r => ({ amount: parseAmountInput(r.amount) ?? NaN, label: r.label.trim() }))
    .sort((a, b) => a.amount - b.amount);
}

/** Client-side checks that mirror the server; returns the errors to show next to the fields. */
export function validateForm(f: StageFormState): FieldErrors {
  const errors: FieldErrors = {};
  if (f.title.trim().length < 2) errors.title = 'Scrie numele etapei.';
  if (f.mode === 'fixed') {
    const amount = parseAmountInput(f.targetAmount);
    if (amount === null) errors.targetAmount = 'Introdu suma necesară.';
    else if (!(amount > 0)) errors.targetAmount = 'Suma trebuie să fie un număr pozitiv, de exemplu 85.000.';
    if (f.displayStyle === 'bricks') {
      const brick = parseAmountInput(f.brickValue);
      if (brick === null || !(brick > 0)) errors.brickValue = 'Scrie cât valorează o cărămidă.';
    }
  }
  if (f.mode === 'open') {
    const list = parseThresholds(f.thresholds);
    if (list.some(t => !(t.amount > 0))) errors.thresholds = 'Fiecare milestone are nevoie de o sumă, de exemplu 25.000.';
    else if (list.some(t => !t.label)) errors.thresholds = 'Scrie ce realizăm la fiecare milestone.';
    else if (list.some((t, i) => i > 0 && t.amount === list[i - 1].amount)) {
      errors.thresholds = 'Milestone-urile trebuie să aibă sume diferite.';
    }
  }
  return errors;
}

export function toInput(f: StageFormState, completedAt: string | null): StageInput {
  const fixed = f.mode === 'fixed';
  return {
    title: f.title.trim(),
    description: f.description.trim() || null,
    targetMode: f.mode,
    targetAmount: fixed ? parseAmountInput(f.targetAmount) : null,
    autoThresholds: f.mode === 'open' ? f.autoThresholds : true,
    displayStyle: fixed ? f.displayStyle : 'bar',
    brickValue: fixed && f.displayStyle === 'bricks' ? parseAmountInput(f.brickValue) : null,
    status: f.status,
    isPublic: f.isPublic,
    completedAt: f.status === 'completed' ? completedAt : null,
    thresholds: f.mode === 'open' ? parseThresholds(f.thresholds) : [],
  };
}

/** The keys of `next` whose value differs from `before` (for the partial PUT). */
export function changedFields(before: StageInput, next: StageInput): Partial<StageInput> {
  const out: Record<string, unknown> = {};
  (Object.keys(next) as (keyof StageInput)[]).forEach(k => {
    if (JSON.stringify(before[k]) !== JSON.stringify(next[k])) out[k] = next[k];
  });
  return out as Partial<StageInput>;
}

/** The server reports only the first problem, as text; put it next to the field it is about. */
export function fieldForServerMessage(message: string): FieldName | null {
  if (/^Titlul/.test(message)) return 'title';
  if (/^Descrierea/.test(message)) return 'description';
  if (/cărămid/.test(message)) return 'brickValue';
  if (/^Introdu suma|^Suma necesară/.test(message)) return 'targetAmount';
  if (/milestone/i.test(message)) return 'thresholds';
  return null;
}
