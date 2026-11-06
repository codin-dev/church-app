'use client';

import { useLeaderWords } from '@/hooks/useLeaderWords';

interface CertificatePaperProps {
  churchName?: string;
  churchAddress?: string;
  /** "Nr. 12 din 25.10.2026" */
  numberLine: string;
  /** The title, or an input for it when editable */
  title: React.ReactNode;
  children: React.ReactNode;
  /** Shown under the header, before the title (e.g. a letter's recipient) */
  beforeTitle?: React.ReactNode;
  /** Shown after the text, before the signatures (e.g. Sunday school grades) */
  after?: React.ReactNode;
  pastorName?: string | null;
  secretaryName?: string | null;
  /** A place for the church's stamp (L.S.) between the signatures */
  showStamp?: boolean;
}

/**
 * A certificate page laid out like the printed PDF (backend/src/templates/certificates/certificate.html):
 * church and number on top, the title, the text, then the signatures. Pass a name as null to leave that
 * signature out.
 */
export default function CertificatePaper({
  churchName, churchAddress, numberLine, beforeTitle, title, children, after, pastorName, secretaryName, showStamp,
}: CertificatePaperProps) {
  const leader = useLeaderWords();
  // Between the two signatures, or after the only one (as in the PDF)
  const stamp = (
    <div
      aria-label="Loc pentru ștampilă"
      className="mt-1 flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-400 text-xs tracking-wider text-slate-500 sm:h-24 sm:w-24"
    >
      L.S.
    </div>
  );
  return (
    <div className="-mx-2 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:mx-0 sm:p-4">
      <div className="mx-auto max-w-[210mm] bg-white px-3 py-5 font-serif text-black shadow-sm sm:px-10 sm:py-10">
        <div className="flex flex-col gap-1 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div>
            <div className="font-bold">{churchName || '…'}</div>
            {churchAddress && <div>{churchAddress}</div>}
          </div>
          <div className="whitespace-nowrap">{numberLine}</div>
        </div>

        {beforeTitle}

        <div className="mb-6 mt-10 text-center sm:mt-14">{title}</div>

        {children}

        {after}

        <div className="mt-10 flex items-start justify-between gap-4 text-sm sm:mt-14">
          {pastorName !== null && (
            <div className="flex-1">
              <div>{leader.title},</div>
              <div className="mt-1">{pastorName || '—'}</div>
            </div>
          )}
          {showStamp && pastorName !== null && stamp}
          {secretaryName !== null && (
            <div className="flex-1">
              <div>Secretar,</div>
              <div className="mt-1">{secretaryName || '—'}</div>
            </div>
          )}
          {showStamp && pastorName === null && stamp}
        </div>
      </div>
    </div>
  );
}

export const paperTitleClass = 'text-xl font-bold uppercase tracking-[0.2em]';
