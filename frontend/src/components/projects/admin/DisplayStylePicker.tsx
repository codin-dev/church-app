import type { ReactNode } from 'react';
import type { DisplayStyle } from '@/lib/api/projects';
import { BarArt, BricksArt } from './OptionArt';

const OPTIONS: { id: DisplayStyle; title: string; desc: string; art: ReactNode }[] = [
  { id: 'bar', title: 'Progress bar', desc: 'Se umple pe măsură ce strângem.', art: <BarArt /> },
  { id: 'bricks', title: 'Cărămizi', desc: 'Fiecare cărămidă valorează o sumă. Se colorează câte una pe măsură ce strângem.', art: <BricksArt /> },
];

export default function DisplayStylePicker({ value, onChange }: { value: DisplayStyle; onChange: (style: DisplayStyle) => void }) {
  return (
    <fieldset>
      <legend className="font-semibold text-ink">Cum se vede progresul</legend>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {OPTIONS.map(o => {
          const on = o.id === value;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o.id)}
              className={`flex flex-col gap-1.5 rounded-2xl p-4 text-left ${
                on ? 'border-2 border-brand bg-brand-50' : 'border border-line bg-white hover:bg-ground'
              }`}
            >
              {o.art}
              <span className="mt-1 font-semibold text-ink">{o.title}</span>
              <span className="text-sm text-ink-soft">{o.desc}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
