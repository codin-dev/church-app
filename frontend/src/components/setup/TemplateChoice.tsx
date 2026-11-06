'use client';

import { actionButtonClass } from './Field';

export const TEMPLATES = [
  {
    key: 'pentecostal',
    title: 'Biserică penticostală',
    text: 'Vine cu tipurile Pastor, Prezbiter și Diacon, rezervate bărbaților, cu angajamentele membrilor și cu texte gata scrise pentru adeverințe, cereri și scrisori.',
  },
  {
    key: 'evangelical',
    title: 'Biserică evanghelică',
    text: 'Vine cu tipurile Pastor, Prezbiter și Diacon, fără restricția „doar bărbați”, cu angajamentele membrilor și cu texte gata scrise pentru adeverințe, cereri și scrisori.',
  },
  {
    key: 'empty',
    title: 'Pornesc de la zero',
    text: 'Nu adaugă niciun tip de slujitor și folosește texte neutre. Tipurile și textele le scrii tu, din Setări.',
  },
] as const;

type TemplateChoiceProps = {
  selected: string;
  /** The template applied in this session, or '' when none is known. */
  applied: string;
  /** True when the church already has servant types, so a template was applied before. */
  hasContent: boolean;
  busy: boolean;
  onSelect: (key: string) => void;
  onApply: () => void;
};

/** The three starting points. A second choice only adds: the notice says so before the switch. */
export default function TemplateChoice({ selected, applied, hasContent, busy, onSelect, onApply }: TemplateChoiceProps) {
  const switching = (applied !== '' || hasContent) && selected !== applied;
  return (
    <fieldset className="space-y-3" aria-describedby="template-help">
      <legend className="text-lg font-semibold text-stone-900">De unde pornim?</legend>
      <p id="template-help" className="text-base text-stone-600">Șablonul alege tipurile de slujitori și textele documentelor. Le poți schimba pe toate mai târziu.</p>
      {TEMPLATES.map(({ key, title, text }) => (
        <div key={key} className={`flex min-h-12 items-start gap-3 rounded-2xl border p-4 ${selected === key ? 'border-brand bg-brand-50' : 'border-stone-300 bg-white'}`}>
          <input id={`template-${key}`} type="radio" name="template" checked={selected === key} onChange={() => onSelect(key)} aria-describedby={`template-${key}-text`} className="mt-1 h-6 w-6 shrink-0 accent-brand" />
          <div>
            <label htmlFor={`template-${key}`} className="block cursor-pointer text-lg font-semibold text-stone-900">{title}{applied === key ? ' (ales)' : ''}</label>
            <p id={`template-${key}-text`} className="text-base text-stone-600">{text}</p>
          </div>
        </div>
      ))}
      {switching && selected && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-base text-amber-900">
          Ai ales deja un șablon. Dacă alegi alt șablon, tipurile rămân, iar textele neschimbate se înlocuiesc. Ce nu vrei poți șterge sau schimba ulterior din Setări.
        </p>
      )}
      <button type="button" onClick={onApply} disabled={busy || !selected || selected === applied} className={actionButtonClass}>
        {busy ? 'Se aplică…' : selected && selected === applied ? 'Șablon ales' : 'Folosește acest șablon'}
      </button>
    </fieldset>
  );
}
