import { AudioLines, Music2, Mic, Minus, Plus, Repeat2, Users } from 'lucide-react';
import type { Singer, TeamPlan } from '@/lib/api/singing';

const vocalRoles = [
  { key: 'lead', label: 'Voci principale', Icon: Mic },
  { key: 'backup', label: 'Voci de fundal', Icon: AudioLines },
] as const;

const accompanimentModes = [
  { key: 'rotation', label: 'Prin rotație', description: 'Distribuie serviciile între cei disponibili.', Icon: Repeat2 },
  { key: 'primary', label: 'Cu titular', description: 'Alege cine are prioritate. La absențe, aplicația caută un înlocuitor.', Icon: Users },
] as const;

type Props = {
  plan: TeamPlan;
  singers: Singer[];
  withPrimary: boolean;
  onModeChange: (withPrimary: boolean) => void;
  onChange: (change: Partial<TeamPlan>) => void;
};

export default function TeamComposition({ plan, singers, withPrimary, onModeChange, onChange }: Props) {
  const accompanists = singers.filter(singer => singer.organ);
  const count = plan.lead + plan.backup + Number(plan.organ);
  return (
    <section className="min-w-0 space-y-4 rounded-2xl border border-line bg-white p-5 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Echipa pentru un serviciu</h2>
        <span aria-live="polite" className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-ink tabular-nums">
          {count} {count === 1 ? 'persoană' : 'persoane'}
        </span>
      </header>
      {count > 1 && <p className="text-sm text-slate-600">
        Când disponibilitatea și rotația permit, fiecare echipă va avea un număr cât mai apropiat de băieți și fete.
      </p>}
      <div className="divide-y divide-slate-100">
        {vocalRoles.map(({ key, label, Icon }) => (
          <div key={key} className="flex items-center justify-between gap-2 py-3">
            <div className="flex items-center gap-3">
              <Icon size={18} className="shrink-0 text-brand-ink" aria-hidden="true"/>
              <div>
                <h3 className="font-medium">{label}</h3>
                <p className="text-xs text-slate-600">{singers.filter(singer => singer[key]).length} în listă</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center rounded-xl border border-line-strong">
              <button type="button" aria-label={'Scade · ' + label} disabled={plan[key] === 0}
                className="grid size-11 place-items-center text-brand-ink disabled:opacity-30"
                onClick={() => onChange({ [key]: plan[key] - 1 })}>
                <Minus size={16} aria-hidden="true"/>
              </button>
              <strong className="w-6 text-center tabular-nums">{plan[key]}</strong>
              <button type="button" aria-label={'Crește · ' + label} disabled={plan[key] === 20}
                className="grid size-11 place-items-center text-brand-ink disabled:opacity-30"
                onClick={() => onChange({ [key]: plan[key] + 1 })}>
                <Plus size={16} aria-hidden="true"/>
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-line bg-slate-50 p-4">
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <Music2 size={20} className="shrink-0 text-brand-ink" aria-hidden="true"/>
          <span>
            <span className="block font-semibold">Acompaniament</span>
            <span className="block text-xs text-slate-600">{plan.organ ? 'O persoană pentru instrument' : 'Dezactivat · Echipele vor avea doar voci.'}</span>
          </span>
          <input type="checkbox" role="switch" aria-label="Include acompaniament" checked={plan.organ}
            className="peer sr-only" onChange={event => onChange({ organ: event.target.checked })}/>
          <span aria-hidden="true"
            className="relative ml-auto h-6 w-11 shrink-0 rounded-full bg-slate-400 transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"/>
        </label>
        {plan.organ && (accompanists.length ? (
          <fieldset className="mt-4 min-w-0">
            <legend className="mb-2 text-sm font-medium">Cum alegem persoana?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {accompanimentModes.map(({ key, label, description, Icon }) => (
                <label key={key} className="cursor-pointer">
                  <input type="radio" name="accompaniment-mode" className="peer sr-only" value={key}
                    aria-label={label} checked={withPrimary === (key === 'primary')}
                    onChange={() => onModeChange(key === 'primary')}/>
                  <span className="block h-full rounded-xl border border-line bg-white p-3 peer-checked:border-brand-ink peer-checked:bg-brand-50 peer-checked:ring-1 peer-checked:ring-brand-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
                    <span className="flex items-center gap-2 text-sm font-semibold"><Icon size={15} aria-hidden="true"/>{label}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-slate-600">{description}</span>
                  </span>
                </label>
              ))}
            </div>
            {withPrimary && (
              <label className="mt-3 block text-sm font-medium">
                Titular la acompaniament
                <select aria-label="Titular la acompaniament" value={plan.primaryOrganistId ?? ''}
                  onChange={event => onChange({ primaryOrganistId: Number(event.target.value) || undefined })}
                  className="mt-1 block min-h-11 w-full rounded-xl border border-line-strong bg-white px-3 text-sm font-normal">
                  <option value="">Alege persoana</option>
                  {accompanists.map(singer => (
                    <option key={singer.member_id} value={singer.member_id}>
                      {singer.member_name} · {singer.lead ? 'și voce principală' : singer.backup ? 'și voce de fundal' : 'doar acompaniament'}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </fieldset>
        ) : (
          <p className="mt-3 text-sm text-amber-900">
            {plan.singerIds
              ? 'Nicio persoană selectată nu are rol de acompaniament. Poți include pe cineva cu acest rol sau poți lăsa locul liber.'
              : 'Nu este nimeni cu acest rol. Poți lăsa locul liber sau poți seta rolul din „Gestionează cântăreții” pe pagina de programări.'}
          </p>
        ))}
      </div>
    </section>
  );
}
