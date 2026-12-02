'use client';

import { useEffect, useRef, useState } from 'react';
import type { Member } from '@/types';
import { memberApi } from '@/lib/memberApi';
import {
  formToPayload, MemberForm, MemberSection, memberToForm, normalizePhoneInForm, validateMemberSection,
} from '@/lib/memberForm';
import PersonalSection from '../form/PersonalSection';
import ContactSection from '../form/ContactSection';
import AddressSection from '../form/AddressSection';
import ChurchSection from '../form/ChurchSection';
import NotesSection from '../form/NotesSection';

export const SECTION_TITLES: Record<MemberSection, string> = {
  personal: 'Informații Personale',
  contact: 'Contact',
  address: 'Adresă',
  church: 'Informații Biserică',
  notes: 'Note',
};

interface EditSectionModalProps {
  member: Member;
  section: MemberSection;
  onClose: () => void;
  onSaved: () => void;
  /** Opens the promote dialog (offered in the church section of a dependent) */
  onPromote?: () => void;
}

/** Edits one card of the member page; sends only that card's fields */
export default function EditSectionModal({ member, section, onClose, onSaved, onPromote }: EditSectionModalProps) {
  const [form, setForm] = useState<MemberForm>(() => memberToForm(member));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const title = SECTION_TITLES[section];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !saving) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
  }, []);

  const change = (patch: Partial<MemberForm>) => setForm(previous => ({ ...previous, ...patch }));

  const save = async () => {
    const problem = validateMemberSection(section, form);
    if (problem) { setError(problem); return; }
    const ready = normalizePhoneInForm(form);
    setForm(ready);
    setSaving(true);
    setError('');
    try {
      await memberApi.update(member.id, formToPayload(ready, [section], memberToForm(member)));
      onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error && saveError.message ? saveError.message : 'Nu am putut salva. Încearcă din nou.');
      setSaving(false);
    }
  };

  const props = { form, onChange: change, idPrefix: `modal-${section}` };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="edit-section-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
          <h2 id="edit-section-title" className="text-xl font-bold text-slate-900">Modifică: {title}</h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Închide"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">✕</button>
        </div>

        <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={event => { event.preventDefault(); save(); }}>
          <div className="overflow-y-auto px-6 py-6">
            {error && (
              <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-medium text-red-800">{error}</div>
            )}
            {section === 'personal' && <PersonalSection {...props} />}
            {section === 'contact' && <ContactSection {...props} />}
            {section === 'address' && <AddressSection {...props} />}
            {section === 'church' && <ChurchSection {...props} onPromote={onPromote} />}
            {section === 'notes' && <NotesSection {...props} />}
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 px-6 py-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={saving}
              className="min-h-12 rounded-xl border border-line-strong bg-surface px-5 font-semibold text-slate-800 hover:bg-slate-50">
              Anulează
            </button>
            <button type="submit" disabled={saving}
              className="min-h-12 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-deep disabled:cursor-wait disabled:bg-brand-300">
              {saving ? 'Se salvează…' : 'Salvează'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
