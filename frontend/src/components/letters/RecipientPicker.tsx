'use client';

import MemberPicker from '@/components/projects/admin/MemberPicker';
import type { LetterVariant } from '@/lib/letterApi';
import { VARIANT_HINTS, VARIANT_LABELS } from './letterLabels';

export type RecipientKind = 'member' | 'other';

export interface Recipient {
  kind: RecipientKind;
  member: { id: number; name: string } | null;
  name: string;
  address: string;
  variant: LetterVariant;
}

export const EMPTY_RECIPIENT: Recipient = { kind: 'member', member: null, name: '', address: '', variant: 'N' };

const fieldClass = 'w-full rounded-xl border border-slate-300 px-3 py-3 focus:outline-none focus:ring-2 focus:ring-green-500';

/**
 * Who the letter goes to: a member (name, address and brother/sister come from the record) or anyone else, typed in.
 * The neutral text is offered only when the chosen type has one (`hasNeutral`).
 */
export default function RecipientPicker({ value, onChange, hasNeutral }: {
  value: Recipient;
  onChange: (value: Recipient) => void;
  hasNeutral: boolean;
}) {
  const set = (patch: Partial<Recipient>) => onChange({ ...value, ...patch });
  const variants: LetterVariant[] = hasNeutral ? ['N', 'M', 'F'] : ['M', 'F'];

  return (
    <div>
      <div role="radiogroup" aria-label="Destinatarul" className="mb-4 grid gap-2 sm:grid-cols-2">
        {([['member', 'Un membru al bisericii', 'Numele și adresa vin din fișa lui'], ['other', 'Altă persoană sau instituție', 'Scrii numele și adresa']] as const).map(([kind, title, hint]) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={value.kind === kind}
            onClick={() => set({ kind })}
            className={`rounded-xl border px-4 py-3 text-left ${value.kind === kind ? 'border-brand bg-brand-50 ring-1 ring-brand' : 'border-line-strong hover:bg-slate-50'}`}
          >
            <span className="block font-medium text-slate-900">{title}</span>
            <span className="text-sm text-slate-600">{hint}</span>
          </button>
        ))}
      </div>

      {value.kind === 'member' ? (
        <div>
          <label htmlFor="letter-member" className="mb-2 block text-sm font-semibold text-slate-800">Membrul</label>
          <MemberPicker id="letter-member" value={value.member} onChange={member => set({ member })} />
          <p className="mt-1 text-xs text-slate-500">Scrisoarea va apărea și în contul membrului, la Documentele mele, după emitere.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          <div>
            <label htmlFor="letter-recipient-name" className="mb-2 block text-sm font-semibold text-slate-800">Numele destinatarului</label>
            <input id="letter-recipient-name" className={fieldClass} value={value.name} maxLength={255}
              placeholder="Primăria Localitatea Exemplu" onChange={e => set({ name: e.target.value })} />
          </div>
          <div>
            <label htmlFor="letter-recipient-address" className="mb-2 block text-sm font-semibold text-slate-800">Adresa</label>
            <textarea id="letter-recipient-address" className={fieldClass} rows={2} value={value.address} maxLength={1000}
              placeholder={'Str. Exemplu nr. 1\nLocalitatea Exemplu'} onChange={e => set({ address: e.target.value })} />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-800">Textul folosit</legend>
            <div className="flex flex-wrap gap-2">
              {variants.map(v => (
                <label key={v} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-4 ${value.variant === v ? 'border-brand bg-brand-50' : 'border-slate-300'}`}>
                  <input type="radio" name="letter-variant" className="h-4 w-4 accent-brand" checked={value.variant === v} onChange={() => set({ variant: v })} />
                  <span className="text-sm text-slate-800">{VARIANT_LABELS[v]} <span className="text-slate-500">({VARIANT_HINTS[v]})</span></span>
                </label>
              ))}
            </div>
            {!hasNeutral && (
              <p className="mt-2 text-xs text-slate-500">
                Tipul ales nu are text neutru, pentru instituții. Îl poți adăuga din Setări → Modele scrisori.
              </p>
            )}
          </fieldset>
        </div>
      )}
    </div>
  );
}
