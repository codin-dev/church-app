import { Bell, Mail, MessageSquare, RotateCcw } from 'lucide-react';
import { smsLength } from '@/lib/smsLength';
import { AlertData, Channel, channels, channelFields, fields, names, Rule } from './rules';

type Props = {
  data: AlertData;
  rule: Rule;
  channel: Channel;
  select: (channel: Channel) => void;
  change: (rule: Rule) => void;
};

export const icons = { push: Bell, email: Mail, sms: MessageSquare };

export function TemplateEditor({ data, rule, channel, select, change }: Props) {
  const event = data.events.find(item => item.id === rule.id)!;
  const original = data.defaults.find(item => item.id === rule.id)!;
  const keys = channelFields[channel];
  const Icon = icons[channel];
  const reference = rule.id.startsWith('publicCertificate.') ? ' #123' : '';
  const sms = smsLength(rule.text + reference);
  const inputStyle = 'mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:outline-focus';

  function restore() {
    const next = { ...rule };
    for (const key of keys) next[key] = original[key];
    change(next);
  }

  return (
    <section className="border-t border-line bg-ground p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-line bg-surface p-1">
          {channels.filter(key => event.canPush || key !== 'push').map(key => (
            <button type="button" key={key} aria-pressed={channel === key} onClick={() => select(key)}
              className={'rounded-lg px-4 py-2 text-sm font-semibold ' + (key === channel ? 'bg-brand text-white' : 'text-ink-soft')}>
              {names[key]}
            </button>
          ))}
        </div>
        <button type="button" onClick={restore} disabled={keys.every(key => rule[key] === original[key])}
          className="flex items-center gap-2 text-sm font-medium text-brand-ink disabled:opacity-60">
          <RotateCcw size={15}/> Restabilește textul inițial
        </button>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          {keys.map(key => {
            const props = {
              id: 'template-' + key, className: inputStyle, maxLength: data.limits[key], value: rule[key],
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change({ ...rule, [key]: e.target.value }),
            };
            return <label key={key} className="block text-sm font-semibold">
              <span className="float-right text-xs font-normal text-ink-soft">{rule[key].length} / {data.limits[key]}</span>
              {fields[key]}
              {key === 'title' || key === 'subject' ? <input {...props}/> : <textarea {...props} rows={channel === 'email' ? 5 : 3}/>}
            </label>;
          })}
          <p className="text-xs leading-5 text-ink-soft">Evitați numele și datele personale. {channel === 'sms'
            ? 'Segmente SMS estimate: ' + sms.segments + '.'
            : channel === 'email' ? (event.url ? 'Linkul se adaugă automat.' : '') : 'La apăsare se deschide lista în aplicație.'}</p>
        </div>
        <div className="min-w-0 rounded-xl bg-brand-100 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-brand-ink"><Icon size={16}/> Previzualizare {names[channel]}</div>
          <div className="whitespace-pre-wrap rounded-xl bg-surface p-4 text-sm leading-6 shadow-sm [overflow-wrap:anywhere]">
            {channel !== 'sms' && <strong className="block">{channel === 'push' ? rule.title : rule.subject}</strong>}
            {channel === 'push' ? rule.body : channel === 'sms' ? rule.text + reference : <>
              {rule.message}{reference}<div className="text-brand-ink underline">{event.url}</div>
              {event.canPush && <p className="mt-3 text-xs text-ink-soft">{data.footer}</p>}
            </>}
          </div>
          {!rule[channel] && <p className="mt-3 text-xs text-ink-soft">Canal oprit pentru acest eveniment. Puteți edita șablonul.</p>}
        </div>
      </div>
    </section>
  );
}
