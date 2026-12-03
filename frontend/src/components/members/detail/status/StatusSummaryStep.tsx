'use client';

import { Lock, LockOpen, UserRound, Users } from 'lucide-react';
import type { MemberStatusImpact } from '@/lib/memberApi';
import { choiceFor, formatDay, STATUS_LABELS, type StatusForm } from '@/lib/memberStatusChange';

const RELATION: Record<string, string> = { head: 'cap de familie', spouse: 'soț/soție', child: 'copil' };

interface Props {
  memberName: string;
  form: StatusForm;
  impact: MemberStatusImpact | null;
  loading: boolean;
  onToggleFamily: (id: number) => void;
}

/** A sentence about the accounts, in plain words */
function accountLines(impact: MemberStatusImpact): { icon: typeof Lock; text: string }[] {
  if (impact.accounts.length === 0) return [{ icon: Lock, text: 'Nu are cont în aplicație.' }];
  return impact.accounts.map(account => {
    switch (account.effect) {
      case 'blocked': return { icon: Lock, text: `Contul ${account.email} va fi blocat și deconectat de pe toate dispozitivele.` };
      case 'kept': return { icon: Lock, text: `Contul ${account.email} rămâne activ (cont de conducere sau contul dumneavoastră).` };
      case 'reactivated': return { icon: LockOpen, text: `Contul ${account.email} va fi deblocat.` };
      default: return { icon: Lock, text: `Contul ${account.email} rămâne cum este.` };
    }
  });
}

/** Step 3: what will happen, said concretely, and on a transfer who of the family leaves too */
export default function StatusSummaryStep({ memberName, form, impact, loading, onToggleFamily }: Props) {
  const choice = choiceFor(form.status!);
  const family = impact?.family ?? [];
  const chosen = new Set(form.familyMemberIds);
  const childLeftAlone = family.some(m => m.suggested && !chosen.has(m.id));
  const parentStays = family.some(m => m.relationship_type !== 'child' && m.is_registered_member && !chosen.has(m.id))
    && family.some(m => m.relationship_type === 'child' && chosen.has(m.id));

  return (
    <div className="space-y-3 text-slate-800">
      <p className="text-base font-semibold text-slate-900">Ce se va întâmpla</p>
      <p className="flex gap-2">
        <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
        <span>
          {memberName} {form.status === 'active' ? 'redevine' : 'devine'} <strong>{STATUS_LABELS[form.status!].toLowerCase()}</strong>{' '}
          din {formatDay(form.effectiveDate)}{choice.needsChurch && form.transferToChurch.trim() ? `, la ${form.transferToChurch.trim()}` : ''}.
        </span>
      </p>

      {loading || !impact ? (
        <p className="text-sm text-slate-500">Se verifică contul și familia…</p>
      ) : (
        <>
          {accountLines(impact).map(({ icon: Icon, text }) => (
            <p key={text} className="flex gap-2">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>{text}</span>
            </p>
          ))}

          {form.status === 'transfer' && family.length > 0 && (
            <fieldset className="rounded-xl bg-slate-50 p-4">
              <legend className="sr-only">Membrii familiei care se mută</legend>
              <p className="mb-2 flex items-center gap-2 text-sm text-slate-600">
                <Users className="h-4 w-4" aria-hidden="true" /> Se mută și din familie:
              </p>
              {family.map(m => (
                <label key={m.id} className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="h-5 w-5" checked={chosen.has(m.id)} onChange={() => onToggleFamily(m.id)} />
                  <span>{m.full_name} <span className="text-slate-500">({RELATION[m.relationship_type]}{m.is_registered_member ? '' : ', aparținător'})</span></span>
                </label>
              ))}
              {childLeftAlone && <p className="mt-2 text-sm text-amber-800">Un copil rămâne în biserică fără niciun părinte activ.</p>}
              {parentStays && <p className="mt-2 text-sm text-amber-800">Un copil pleacă, iar un părinte rămâne. Verificați alegerea.</p>}
            </fieldset>
          )}

          {form.status !== 'transfer' && form.status !== 'active' && (
            <p className="flex gap-2 text-sm text-slate-600">
              <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Rămâne în familie, afișat ca membru plecat.
            </p>
          )}
        </>
      )}
    </div>
  );
}
