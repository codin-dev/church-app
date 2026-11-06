import type { ReactNode } from 'react';
import type { TargetMode } from '@/lib/api/projects';
import { FixedTargetArt, NoTargetArt, OpenTargetArt } from './OptionArt';

const OPTIONS: { id: TargetMode; title: string; desc: string; art: ReactNode }[] = [
  { id: 'fixed', title: 'Da, o sumă fixă', desc: 'Avem o ofertă sau un deviz. Arătăm cât mai lipsește.', art: <FixedTargetArt /> },
  { id: 'open', title: 'Nu încă — strângem pas cu pas', desc: 'Când atingem un pas, îl arătăm pe următorul.', art: <OpenTargetArt /> },
  { id: 'none', title: 'Fără o sumă anume', desc: 'Arătăm doar cât s-a strâns.', art: <NoTargetArt /> },
];

export default function TargetModePicker({ value, onChange }: { value: TargetMode; onChange: (mode: TargetMode) => void }) {
  return (
    <fieldset>
      <legend className="font-semibold text-ink">Știm de câți bani avem nevoie?</legend>
      <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-3">
        {OPTIONS.map(o => {
          const on = o.id === value;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o.id)}
              className={`flex min-h-28 flex-col gap-1.5 rounded-2xl p-4 text-left ${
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
