import { useState } from 'react';
import { Singer, TeamPlan } from '@/lib/api/singing';
import { formatServiceLabel } from '@/lib/serviceLabel';

export default function Exceptions({ plan, singers, selectedSingers, change }: {
  plan: TeamPlan; singers: Singer[]; selectedSingers: Singer[]; change: (plan: Partial<TeamPlan>) => void;
}) {
  const [id, setId] = useState(0);
  const selected = selectedSingers.some(singer => singer.member_id === id) ? id : 0;
  const [date, setDate] = useState('');
  const [service, setService] = useState('');
  const services = plan.days.find(d => d.dayOfWeek === new Date(date + 'T12:00:00').getDay())?.services;
  const field = 'rounded-xl border border-line-strong min-h-11 px-3 bg-white max-w-full';
  return <details className="p-4 border border-line rounded-2xl bg-white text-sm">
    <summary className="cursor-pointer font-semibold">Absențe pentru această programare ({plan.exceptions.length})</summary>
    <p className="text-slate-600 my-3">Absențele deja înregistrate sunt luate în calcul automat. Aici poți adăuga excepții pentru perioada aleasă.</p>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Persoană absentă" className={field} value={selected} onChange={e => setId(Number(e.target.value))}>
        <option value={0}>Alege persoana</option>
        {selectedSingers.map(s => <option key={s.member_id} value={s.member_id}>{s.member_name}</option>)}
      </select>
      <input className={field} aria-label="Data absenței" type="date" min={plan.start} max={plan.end} value={date}
        onChange={e => { setDate(e.target.value); setService(''); }}/>
      <select className={field} aria-label="Serviciu" value={service} onChange={e => setService(e.target.value)}>
        <option value="">Toată ziua</option>
        {services?.map(s => <option key={s} value={s}>{formatServiceLabel(s)}</option>)}
      </select>
      <button className="font-medium text-brand-ink disabled:opacity-40 min-h-11" disabled={!selected || !services || date < plan.start || date > plan.end ||
        plan.exceptions.some(x => x.id === id && x.date === date && x.service === service)}
        onClick={() => change({ exceptions: [...plan.exceptions, { id, date, service }] })}>Adaugă absența</button>
    </div>
    {date && !services && <p className="mt-2">Nu ai selectat servicii în această zi.</p>}
    {plan.exceptions.map((x, i) => <div key={i} className="mt-3">
      {singers.find(s => s.member_id === x.id)?.member_name} · {x.date} · {formatServiceLabel(x.service) || 'Toată ziua'}
      <button className="ml-3 text-red-700" onClick={() => change({ exceptions: plan.exceptions.filter(y => y !== x) })}>Elimină</button>
    </div>)}
  </details>;
}
