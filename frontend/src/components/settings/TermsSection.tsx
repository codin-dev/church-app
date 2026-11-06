'use client';

import { useState } from 'react';

export type TermsValues = {
  term_leader: string;
  term_leader_plural: string;
  /** A JSON list of texts, as the API stores it */
  membership_commitments: string;
};

type TermsSectionProps = {
  values: TermsValues;
  onChange: (name: keyof TermsValues, value: string) => void;
};

const inputClass = 'w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none';

/** The stored JSON list as one commitment per line; anything that is not a list of texts is an empty list */
function linesOf(stored: string): string {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').join('\n') : '';
  } catch {
    return '';
  }
}

/** The text typed, one commitment per line, as the JSON list the API stores; blank lines are dropped */
export function commitmentsToStored(text: string): string {
  return JSON.stringify(text.split('\n').map(line => line.trim()).filter(Boolean));
}

/** What the church calls its leader, and what a new member commits to respect */
export default function TermsSection({ values, onChange }: TermsSectionProps) {
  // Kept as typed, so a new line does not vanish while the person writes
  const incomplete = (values.term_leader.trim() === '') !== (values.term_leader_plural.trim() === '');
  const [commitments, setCommitments] = useState(() => linesOf(values.membership_commitments));
  return (
    <div className="border-t pt-6">
      <h3 className="text-lg font-semibold text-slate-900 mb-1">Termeni folosiți</h3>
      <p className="text-sm text-slate-600 mb-4">
        Cum numiți persoana care conduce biserica. Apare în meniu, pe documente și în mesaje. Completați ambele denumiri, la singular și la plural, sau lăsați-le pe amândouă goale pentru „Pastor”.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="settings-term-leader" className="block text-sm font-semibold text-slate-800 mb-2">La singular</label>
          <input id="settings-term-leader" type="text" maxLength={40} placeholder="Pastor" value={values.term_leader}
            onChange={(e) => onChange('term_leader', e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="settings-term-leader-plural" className="block text-sm font-semibold text-slate-800 mb-2">La plural</label>
          <input id="settings-term-leader-plural" type="text" maxLength={40} placeholder="Pastori" value={values.term_leader_plural}
            onChange={(e) => onChange('term_leader_plural', e.target.value)} className={inputClass} />
        </div>
      </div>
      {incomplete && (
        <p role="alert" className="mt-3 text-sm font-semibold text-red-800">
          Completați și denumirea la {values.term_leader.trim() ? 'plural' : 'singular'}, ca să se salveze. Altfel se folosește „Pastor”.
        </p>
      )}

      <h3 className="text-lg font-semibold text-slate-900 mt-6 mb-1">Angajamentele membrilor</h3>
      <p className="text-sm text-slate-600 mb-4">
        Ce se angajează să respecte cine cere să devină membru, câte unul pe rând. Dacă lista rămâne goală, cererea de membru
        nu mai are acest pas.
      </p>
      <label htmlFor="settings-commitments" className="sr-only">Angajamentele membrilor, câte unul pe rând</label>
      <textarea id="settings-commitments" rows={4} value={commitments}
        onChange={(e) => {
          setCommitments(e.target.value);
          onChange('membership_commitments', commitmentsToStored(e.target.value));
        }}
        placeholder={'Mărturisirea de credință a bisericii\nRânduiala și îndatoririle membrilor'}
        className={inputClass} />
    </div>
  );
}
