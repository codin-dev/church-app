'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, ChevronDown, Clock3, FilePenLine } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { AlertData, Channel, channels, firstInvalid, names, Rule, Settings, Section, sections } from './rules';
import { QueueStatus } from './QueueStatus';
import { icons, TemplateEditor } from './TemplateEditor';

const endpoint = '/settings/approval-alerts';
const grid = 'grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_5rem_5rem_7rem]';
const button = 'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold';

function Notifications() {
  const [saved, setSaved] = useState<AlertData>();
  const [data, setData] = useState<AlertData>();
  const [section, setSection] = useState<Section>('staff');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState('');
  const [channel, setChannel] = useState<Channel>('push');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const dirty = JSON.stringify(saved) !== JSON.stringify(data);

  useEffect(() => {
    api.get<AlertData>(endpoint).then(({ data }) => {
      if (!data) throw new Error();
      setSaved(data);
      setData(data);
    }).catch(() => setStatus('Nu am putut încărca notificările. Reîncărcați pagina.'));
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!data) return <p role="status">{status || 'Se încarcă notificările…'}</p>;
  const categories = [...new Set(data.events.map(item => item.category).filter(Boolean))];

  const templates = data.templates ?? [];
  const visible = section === 'staff' || section === 'applicant'
    ? data.events.filter(item => item.category === category)
    : templates.filter(item => item.section === section);

  function switchTo(value: string) {
    setOpen('');
    setCategory(value);
  }

  function change(rule: Rule) {
    setData(prev => prev && { ...prev, rules: prev.rules.map(item => item.id === rule.id ? rule : item) });
    setStatus('');
  }

  async function save(current: AlertData) {
    const invalid = firstInvalid(current);
    if (invalid) {
      const group = current.events.find(event => event.id === invalid.id)?.category ?? '';
      setSection(templates.find(item => item.id === invalid.id)?.section ?? (group ? 'applicant' : 'staff'));
      setCategory(group);
      setOpen(invalid.id);
      setChannel(invalid.channel);
      setStatus('Verificați șablonul marcat.');
      requestAnimationFrame(() => document.getElementById('template-' + invalid.field)?.focus());
      return;
    }
    setBusy(true);
    try {
      const result = await api.put<Settings>(endpoint, { group: current.group, rules: current.rules });
      if (!result.data) throw new Error();
      const next = { ...current, ...result.data };
      setSaved(next);
      setData(next);
      setStatus('Modificările au fost salvate.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Salvarea a eșuat. Încercați din nou.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="mx-auto max-w-5xl space-y-5 pb-6 text-ink">
    <Link href="/dashboard/settings" className="inline-flex items-center gap-2 text-sm text-ink-soft hover:underline"><ArrowLeft size={16}/> Setări generale</Link>
    <div>
      <h1 className="font-display text-3xl font-semibold">Notificări</h1>
      <p className="mt-2 text-sm text-ink-soft">Alegeți canalele și personalizați mesajele pentru fiecare eveniment.</p>
    </div>
    <QueueStatus/>
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1 sm:grid-cols-3 lg:grid-cols-6">
        {(Object.keys(sections) as Section[]).map(key => <button key={key} aria-pressed={section === key}
          onClick={() => {
            if (section !== key) { setSection(key); switchTo(key === 'applicant' ? categories[0] : ''); }
          }} className={'rounded-lg px-1 py-3 text-sm font-semibold ' +
            (section === key ? 'bg-brand text-white' : 'text-ink-soft hover:bg-brand-50')}>
          {sections[key]}
        </button>)}
      </div>
      {section === 'applicant' && <>
        <label className="flex flex-wrap items-center gap-3 text-sm font-semibold">Tip de cerere
          <select className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 sm:w-auto"
            value={category} onChange={event => switchTo(event.target.value)}>
            {categories.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <p className="text-sm leading-6 text-ink-soft">{data.events.find(item => item.category === category)?.canPush
          ? 'Solicitantul primește mesajele pe canalele activate în profilul său.'
          : 'Fără cont activ, solicitantul primește mesaje doar prin datele de contact disponibile. Activați SMS pentru cei care au indicat doar un telefon.'}</p>
      </>}
      <div className="text-sm leading-6 text-ink-soft">
        {section === 'staff' && 'Toți administratorii și persoanele cu drept de aprobare, inclusiv secretarii și pastorii, primesc alerte pe canalele activate și în profilul lor.'}
        {section === 'schedule' && 'Fiecare persoană primește programările sale, iar responsabilii primesc alerte despre indisponibilitățile care afectează programările. Modificările prin SMS se grupează timp de 5 minute.'}
        {section === 'agenda' && 'Persoanele care pot vedea agenda primesc modificările făcute de ceilalți și reamintirea de la ora 18 pentru ziua următoare.'}
        {section === 'auth' && 'Alerta de conectare este opțională. Codurile și mesajele de securitate rămân active. Puteți edita textele păstrând variabilele obligatorii. Previzualizarea folosește date fictive.'}
        {section === 'other' && <>Mesajele de test se trimit imediat. Pentru actualizarea datelor, folosiți <Link className="underline" href="/dashboard/settings/update-request-models">șabloanele de email, SMS și WhatsApp</Link>.</>}
      </div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <div className={grid + ' hidden bg-slate-100 px-5 py-3 text-sm font-semibold text-ink-soft sm:grid'}>
          <span>{category ? 'Etapă' : 'Eveniment'}</span>
          {channels.map(key => {
            const Icon = icons[key];
            return <span key={key} className="flex items-center justify-center gap-1.5"><Icon size={16}/>{names[key]}</span>;
          })}
          <span className="text-center">Mesaje</span>
        </div>
        {visible.map(event => {
          const locked = 'locked' in event && event.locked;
          const available = 'channels' in event ? event.channels : channels.filter(key => event.canPush || key !== 'push');
          const rule = data.rules.find(item => item.id === event.id)!;
          const expanded = open === rule.id;
          return <div key={rule.id} className="border-line first:border-0 [&+div]:border-t">
            <div className={grid + ' grid-cols-3 px-4 py-4 sm:px-5 ' + (expanded ? 'bg-brand-50' : '')}>
              <span className="col-span-2 text-sm font-semibold sm:col-span-1">{event.label}</span>
              {channels.map(key => <div key={key} className="flex flex-col items-center gap-2">
                <span className="text-xs text-ink-soft sm:hidden">{names[key]}</span>
                {!available.includes(key) ? <span aria-label="Indisponibil">—</span> : locked ?
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink"><Check size={16}/> Activ</span> :
                  <button type="button" role="switch" aria-checked={rule[key]} aria-label={event.label + ' · ' + names[key]}
                    onClick={() => change({ ...rule, [key]: !rule[key] })}
                    className={'flex h-6 w-11 items-center rounded-full p-1 ' + (rule[key] ? 'bg-teal-700' : 'bg-slate-400')}>
                    <span className={'grid h-4 w-4 place-items-center rounded-full bg-[#fff] text-teal-700 shadow-sm transition-transform ' + (rule[key] ? 'translate-x-5' : '')}>
                      {rule[key] && <Check size={12} strokeWidth={3}/>}
                    </span>
                  </button>}
              </div>)}
              <button aria-expanded={expanded} aria-label={'Șabloane · ' + event.label}
                onClick={() => { setOpen(expanded ? '' : rule.id); setChannel(available[0]); }}
                className={button + ' col-start-3 row-start-1 px-1 text-brand-ink hover:bg-brand-100 sm:col-auto sm:row-auto'}>
                {expanded ? <ChevronDown size={16}/> : <FilePenLine size={16}/>} {expanded ? 'Închide' : 'Șabloane'}
              </button>
            </div>
            {expanded && <TemplateEditor rule={rule} data={data} channel={channel} select={setChannel} change={change}/>}
          </div>;
        })}
      </div>
      {section === 'staff' && <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-4 text-sm">
        <Clock3 size={19} className="shrink-0 text-brand-ink"/>
        <span className="flex-1"><strong>Grupează alertele timp de un minut</strong>
          <span className="mt-1 block text-ink-soft">Prima alertă pleacă imediat. Celelalte de același tip ajung într-un singur mesaj. Debifați pentru fiecare cerere în parte.</span>
        </span>
        <input type="checkbox" className="size-5 accent-teal-700" checked={data.group}
          onChange={e => { setData({ ...data, group: e.target.checked }); setStatus(''); }}/>
      </label>}
    </fieldset>
    <p className="text-sm leading-6 text-ink-soft">Configurați <Link className="underline" href="/dashboard/settings/email">emailul</Link> și <Link className="underline" href="/dashboard/settings/sms">serviciul SMS</Link>. SMS-urile pot genera costuri. Activați push pe telefon din <Link className="underline" href="/dashboard/profile">Profilul meu</Link>.</p>
    <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-line bg-surface p-3 shadow-sheet">
      <span role="status" className="mr-auto text-sm text-ink-soft">{status || (dirty ? 'Modificări nesalvate' : '')}</span>
      {dirty && <button className={button} disabled={busy} onClick={() => { setData(saved); setStatus(''); }}>Renunță</button>}
      <button className={button + ' bg-brand text-white disabled:opacity-60'} disabled={busy || !dirty} onClick={() => save(data)}>
        {busy ? 'Se salvează…' : 'Salvează modificările'}
      </button>
    </div>
  </div>;
}

export default function NotificationsPage() {
  return <ProtectedRoute requiredPermission="manage_settings"><Notifications/></ProtectedRoute>;
}
