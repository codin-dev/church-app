'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { memberApi, type MemberStatusImpact } from '@/lib/memberApi';
import { todayInBucharest } from '@/lib/projectFormat';
import {
  calendarDay, choiceFor, detailsError, emptyForm, statusPayload, STATUS_LABELS, type MemberStatusValue, type StatusForm,
} from '@/lib/memberStatusChange';
import type { Member } from '@/types';
import StatusChoiceStep from './status/StatusChoiceStep';
import StatusDetailsStep from './status/StatusDetailsStep';
import StatusSummaryStep from './status/StatusSummaryStep';

interface MemberStatusDialogProps {
  member: Member;
  /** Opens straight on the details of this status (e.g. "Reactivează" from the banner) */
  initialStatus?: MemberStatusValue;
  onClose: () => void;
  /** Called after the change, with a short message for the page to show */
  onChanged: (message: string) => void;
}

/** The form for a status the member already has: its details, so a mistake can be fixed */
function formFromMember(member: Member, status: MemberStatusValue, today: string): StatusForm {
  const form = { ...emptyForm(today), status };
  if (status !== member.member_status || status === 'active') return form;
  return {
    ...form,
    effectiveDate: calendarDay(member.left_date ? String(member.left_date) : null) || today,
    reason: member.reason_for_leaving ?? '',
    transferToChurch: member.transfer_to_church ?? '',
    notes: member.left_notes ?? '',
  };
}

/** Three steps: what happened, the details it needs, what the change will do. Replaces the old select form. */
export default function MemberStatusDialog({ member, initialStatus, onClose, onChanged }: MemberStatusDialogProps) {
  const today = todayInBucharest();
  const current = (member.member_status || 'active') as MemberStatusValue;
  const [step, setStep] = useState(initialStatus ? 2 : 1);
  const [form, setForm] = useState<StatusForm>(() =>
    initialStatus ? formFromMember(member, initialStatus, today) : emptyForm(today));
  const [error, setError] = useState('');
  // The preview, for the status it was loaded for: going back and forth keeps the family choice
  const [impact, setImpact] = useState<{ status: MemberStatusValue; data: MemberStatusImpact } | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const patch = (change: Partial<StatusForm>) => { setForm(f => ({ ...f, ...change })); setError(''); };

  const loadImpact = async (status: MemberStatusValue) => {
    setLoadingImpact(true);
    setImpact(null);
    try {
      const response = await memberApi.getStatusImpact(member.id, status);
      const data = response.data ?? { accounts: [], family: [] };
      setImpact({ status, data });
      // Correcting a transfer must not tick again the family members who were left out on purpose
      const correcting = status === current && current !== 'active';
      setForm(f => ({ ...f, familyMemberIds: correcting ? [] : data.family.filter(m => m.suggested).map(m => m.id) }));
    } catch {
      setError('Nu am putut verifica contul și familia. Încercați din nou.');
    } finally {
      setLoadingImpact(false);
    }
  };

  const next = async () => {
    if (step === 1) {
      if (!form.status) { setError('Alegeți una din variante.'); return; }
      setStep(2);
      return;
    }
    if (step === 2) {
      const problem = detailsError(form, today);
      if (problem) { setError(problem); return; }
      setStep(3);
      if (impact?.status !== form.status) loadImpact(form.status!);
      return;
    }
    setSaving(true);
    try {
      await memberApi.updateMemberStatus(member.id, statusPayload(form));
      const others = form.status === 'transfer' ? form.familyMemberIds.length : 0;
      const label = STATUS_LABELS[form.status!].toLowerCase();
      onChanged(others > 0
        ? `${member.full_name} și încă ${others === 1 ? 'o persoană' : `${others} persoane`} din familie au fost transferați.`
        : form.status === 'active' ? `${member.full_name} este din nou membru activ.` : `${member.full_name} este acum ${label}.`);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Nu am putut salva schimbarea. Încercați din nou.');
      setSaving(false);
    }
  };

  const back = () => { setError(''); if (step > 1) setStep(step - 1); else onClose(); };
  const choose = (status: MemberStatusValue) => {
    if (status !== form.status) setImpact(null);
    setForm(formFromMember(member, status, today));
    setError('');
  };
  const toggleFamily = (id: number) => setForm(f => ({
    ...f, familyMemberIds: f.familyMemberIds.includes(id) ? f.familyMemberIds.filter(x => x !== id) : [...f.familyMemberIds, id],
  }));

  const confirmLabel = form.status ? choiceFor(form.status).confirmLabel : 'Confirmă';
  const danger = step === 3 && form.status !== 'active';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="status-dialog-title"
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-2xl bg-surface shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-line p-5">
          <div>
            <h2 id="status-dialog-title" className="text-xl font-semibold text-slate-900">Schimbă statusul</h2>
            <p className="text-sm text-slate-600">{member.full_name} · acum {STATUS_LABELS[current].toLowerCase()}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-sm text-slate-500">Pasul {step} din 3</span>
            <button type="button" onClick={onClose} disabled={saving} aria-label="Închide"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex gap-1.5 px-5 pt-4" aria-hidden="true">
          {[1, 2, 3].map(i => <div key={i} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-brand' : 'bg-slate-200'}`} />)}
        </div>

        <div className="overflow-y-auto p-5">
          {step === 1 && <StatusChoiceStep current={current} selected={form.status} onSelect={choose} />}
          {step === 2 && <StatusDetailsStep form={form} today={today} onChange={patch} />}
          {step === 3 && (
            <StatusSummaryStep memberName={member.full_name} form={form} impact={impact?.data ?? null} loading={loadingImpact} onToggleFamily={toggleFamily} />
          )}
          {error && <p role="alert" className="mt-4 text-sm font-medium text-red-700">{error}</p>}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-line p-5 sm:flex-row sm:justify-end">
          <button type="button" onClick={back} disabled={saving}
            className="min-h-12 rounded-xl border border-line-strong bg-surface px-5 text-slate-800 hover:bg-slate-50 disabled:opacity-50">
            {step === 1 ? 'Anulează' : 'Înapoi'}
          </button>
          <button type="button" onClick={next} disabled={saving || (step === 3 && (loadingImpact || !impact))}
            className={`min-h-12 rounded-xl px-6 font-semibold text-white disabled:opacity-50 ${danger ? 'bg-red-700 hover:bg-red-800' : 'bg-brand hover:bg-brand-deep'}`}>
            {step < 3 ? 'Continuă' : saving ? 'Se salvează…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
