'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CertificateRequestWithCertificate, Gender } from '@/types';
import { getCertificateTypeName } from './RequestsList';
import RequestDialog from './RequestDialog';
import CertificateDocumentEditor from './CertificateDocumentEditor';
import { dialogPrimaryButtonClass, dialogSecondaryButtonClass, RequestExtraData } from './requestHelpers';

interface ApproveRequestModalProps {
  request: CertificateRequestWithCertificate;
  isRegenerating: boolean;
  /** Read-only: the number the certificate will get, or keeps when regenerating */
  certificateNumber: string;
  data: RequestExtraData;
  onDataChange: (data: RequestExtraData) => void;
  confirmPublicApplicant: boolean;
  onConfirmPublicApplicantChange: (value: boolean) => void;
  actionLoading: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}

const inputClass = 'w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-green-500 focus:outline-none';
const gradeInputClass = 'min-h-12 px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-green-500 focus:outline-none';

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  hint?: string;
}

function TextField({ id, label, value, onChange, placeholder, hint }: TextFieldProps) {
  return (
    <div className="mb-4">
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800 mb-2">{label}</label>
      <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} placeholder={placeholder} />
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function GradesEditor({ data, onDataChange }: { data: RequestExtraData; onDataChange: (data: RequestExtraData) => void }) {
  const grades: any[] = Array.isArray(data.grades) ? data.grades : [];
  const updateGrade = (idx: number, field: 'date' | 'grade', value: string) => {
    const newGrades = [...grades];
    newGrades[idx] = { ...grades[idx], [field]: value };
    onDataChange({ ...data, grades: newGrades });
  };

  return (
    <div className="mb-4">
      <span className="block text-sm font-semibold text-slate-800 mb-2">Note</span>
      <div className="space-y-2">
        {grades.map((grade, idx) => (
          <div key={idx} className="flex gap-2 items-center">
            <input
              type="text"
              aria-label={`Data notei ${idx + 1}`}
              value={grade.date || ''}
              onChange={(e) => updateGrade(idx, 'date', e.target.value)}
              className={`${gradeInputClass} min-w-0 flex-1`}
              placeholder="Data (ex: 15 Dec 2024)"
            />
            <input
              type="text"
              aria-label={`Nota ${idx + 1}`}
              value={grade.grade || ''}
              onChange={(e) => updateGrade(idx, 'grade', e.target.value)}
              className={`${gradeInputClass} w-24`}
              placeholder="Nota"
            />
            <button
              type="button"
              onClick={() => onDataChange({ ...data, grades: grades.filter((_, i) => i !== idx) })}
              className="flex h-12 w-12 shrink-0 items-center justify-center text-red-600 hover:bg-red-50 rounded-xl"
              title="Șterge"
              aria-label={`Șterge nota ${idx + 1}`}
            >
              <Trash2 className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => onDataChange({ ...data, grades: [...grades, { date: '', grade: '' }] })}
          className="inline-flex min-h-12 items-center gap-1 text-sm font-medium text-brand-ink hover:text-brand-deep"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Adaugă notă
        </button>
      </div>
    </div>
  );
}

/** Approve a request (or regenerate its certificate): shows the registry number, edits type-specific fields. */
export default function ApproveRequestModal({
  request,
  isRegenerating,
  certificateNumber,
  data,
  onDataChange,
  confirmPublicApplicant,
  onConfirmPublicApplicantChange,
  actionLoading,
  onCancel,
  onSubmit,
}: ApproveRequestModalProps) {
  const isPublic = request.request_source === 'public';
  const type = request.certificate_type;
  const setField = (field: string) => (value: string) => onDataChange({ ...data, [field]: value });
  // The text needs a variant (men's or women's) before it can be issued
  const [textGender, setTextGender] = useState<Gender | null>(null);

  return (
    <RequestDialog onCancel={onCancel} busy={actionLoading}
      id="approve-request"
      title={isRegenerating ? 'Regenerează adeverința' : 'Aprobă cererea'}
      size="xl"
    >
      <p className="text-sm text-slate-600 mb-4">
        Cerere #{request.id} - {request.member_full_name}
      </p>
      {isPublic && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-5 text-amber-900">
          Motivul va fi trimis solicitantului prin {request.applicant_contact_method === 'phone' ? 'SMS' : 'email'}. Nu includeți informații sensibile.
        </p>
      )}
      <p className="text-sm text-slate-600 mb-4">Tip: {getCertificateTypeName(type)}</p>

      {!isRegenerating && isPublic && (
        <label className="mb-5 flex cursor-pointer items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-5 text-amber-950">
          <input
            type="checkbox"
            checked={confirmPublicApplicant}
            onChange={(e) => onConfirmPublicApplicantChange(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-amber-700"
          />
          <span>
            Am verificat manual că solicitantul este părinte/tutore sau este autorizat să ceară adeverința. Codul de contact nu confirmă identitatea.
          </span>
        </label>
      )}

      {certificateNumber && (
        <p className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-base font-semibold text-slate-800">
          {isRegenerating ? `Păstrează nr. ${certificateNumber}` : `Va primi nr. ${certificateNumber}`}
        </p>
      )}

      {type === 'transfer' && (
        <>
          <TextField
            id="requests-transferToChurch"
            label="Biserica de transfer"
            value={data.transferToChurch || ''}
            onChange={setField('transferToChurch')}
            placeholder="ex: Biserica Exemplu Localitatea Exemplu"
            hint="Apare în textul de mai jos și în fișa membrului."
          />
        </>
      )}

      {(type === 'sunday_school' || type === 'sunday_school_initial') && (
        <>
          <TextField id="requests-childName" label="Numele copilului" value={data.childName || ''} onChange={setField('childName')} placeholder="Nume complet copil" />
          <TextField id="requests-schoolName" label="Școală" value={data.schoolName || ''} onChange={setField('schoolName')} placeholder="Numele școlii" />
          <TextField id="requests-className" label="Clasa" value={data.className || ''} onChange={setField('className')} placeholder="Clasa (ex: a 3-a)" />
        </>
      )}

      {type === 'sunday_school' && <GradesEditor data={data} onDataChange={onDataChange} />}

      <CertificateDocumentEditor
        request={request}
        certificateNumber={certificateNumber}
        isRegenerating={isRegenerating}
        data={data}
        onDataChange={onDataChange}
        onGenderChange={setTextGender}
      />

      <div data-actions className="flex flex-col-reverse gap-3 mt-6 sm:flex-row">
        <button type="button" data-dismiss disabled={actionLoading} className={dialogSecondaryButtonClass}>
          Anulează
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={actionLoading || !textGender || (isPublic && !isRegenerating && !confirmPublicApplicant)}
          title={textGender ? undefined : 'Alege mai întâi varianta textului'}
          className={dialogPrimaryButtonClass}
        >
          {actionLoading
            ? 'Se procesează...'
            : isRegenerating ? 'Confirmă regenerarea' : 'Confirmă aprobarea'}
        </button>
      </div>
    </RequestDialog>
  );
}
