import { AudioLines, ChevronDown, Mic, Music2, Users } from 'lucide-react';
import type { TeamPlan, TeamView } from '@/lib/api/singing';
import { formatServiceLabel } from '@/lib/serviceLabel';

const weekdays = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
const date = (value: string) => new Date(value + 'T12:00:00').toLocaleDateString('ro-RO', {
  day: 'numeric', month: 'short', year: 'numeric',
});

export default function TeamPlanSummary({ plan, people, preview }: {
  plan: TeamPlan; people: TeamView['people']; preview: boolean;
}) {
  const count = plan.lead + plan.backup + Number(plan.organ);
  const names = new Map(people.map(person => [person.id, person.name]));
  const name = (id: number) => names.get(id) ?? 'Persoană care nu mai este în listă';
  const selectedIds = plan.singerIds && new Set(plan.singerIds);
  const exceptions = selectedIds ? plan.exceptions.filter(exception => selectedIds.has(exception.id)) : plan.exceptions;
  const accompaniment = !plan.organ ? 'Fără acompaniament' : plan.primaryOrganistId
    ? 'Acompaniament · Titular · ' + name(plan.primaryOrganistId) : 'Acompaniament prin rotație';

  return <details open={preview} className="group/plan mb-4 rounded-2xl border border-line bg-white text-sm">
    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl p-4 hover:bg-slate-50 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
      <span className="mr-auto flex items-center gap-2 font-semibold text-ink">
        <ChevronDown size={18} aria-hidden="true" className="-rotate-90 transition-transform group-open/plan:rotate-0"/>
        {preview ? 'Configurația aleasă' : 'Configurația inițială'}
      </span>
      <span className="flex items-center gap-2 font-semibold text-brand-ink"><Users size={16} aria-hidden="true"/>
        {count} {count === 1 ? 'persoană' : 'persoane'} pe serviciu
      </span>
      <span className={'inline-flex items-center gap-2 rounded-lg px-3 py-2 font-medium ' +
        (plan.organ ? 'bg-brand-50 text-brand-ink' : 'bg-amber-50 text-amber-900')}>
        <Music2 size={16} aria-hidden="true" className="shrink-0"/>{accompaniment}
      </span>
    </summary>
    <div className="mx-4 border-t border-line pb-4">
      <div className="my-3 flex flex-wrap gap-2">
        {plan.lead > 0 && <span className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2">
          <Mic size={16}/>{plan.lead} {plan.lead === 1 ? 'voce principală' : 'voci principale'}
        </span>}
        {plan.backup > 0 && <span className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2">
          <AudioLines size={16}/>{plan.backup} {plan.backup === 1 ? 'voce de fundal' : 'voci de fundal'}
        </span>}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-600">
        <span>{date(plan.start)} – {date(plan.end)}</span>
        {plan.days.map(day => <span key={day.dayOfWeek}>
          {weekdays[day.dayOfWeek]} · {day.services.map(formatServiceLabel).join(' și ')}
        </span>)}
      </div>
      {selectedIds && <details className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer font-medium text-brand-ink">Cântăreți selectați ({selectedIds.size})</summary>
        <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from(selectedIds, id => <li key={id}>{name(id)}</li>)}
        </ul>
      </details>}
      {exceptions.length > 0 && <details className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer font-medium text-brand-ink">Absențe adăugate la generare ({exceptions.length})</summary>
        <ul className="mt-2 space-y-1">{exceptions.map((x, i) => <li key={i}>
          {name(x.id)} · {date(x.date)} · {formatServiceLabel(x.service) || 'Toată ziua'}
        </li>)}</ul>
      </details>}
    </div>
  </details>;
}
