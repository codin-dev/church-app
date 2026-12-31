import { Bell, Mail, MessageSquare, RotateCcw } from 'lucide-react';
import { smsLength } from '@/lib/smsLength';
import { AlertData, Channel, channels, editableFields, fields, issue, names, preview, Rule } from './rules';

type Props = {
  data: AlertData;
  rule: Rule;
  channel: Channel;
  select: (channel: Channel) => void;
  change: (rule: Rule) => void;
};

export const icons = { push: Bell, email: Mail, sms: MessageSquare };

export function TemplateEditor({ data, rule, channel, select, change }: Props) {
  const event = data.events.find(item => item.id === rule.id);
  const template = data.templates?.find(item => item.id === rule.id);
  const original = data.defaults.find(item => item.id === rule.id)!;
  const keys = editableFields(channel, template);
  const Icon = icons[channel];
  const reference = rule.id.startsWith('publicCertificate.') ? ' #123' : '';
  const available = template?.channels ?? channels.filter(key => event?.canPush || key !== 'push');
  const footer = data.rules.find(item => item.id === 'footer')?.message ?? data.footer;
  const url = event?.url ?? template?.url;
  const showFooter = event?.canPush || Boolean(template?.url);
  const render = (text: string) => template ? preview(rule.id, text) : text;
  const title = channel === 'push' ? rule.title : rule.subject;
  const content = render(channel === 'push' ? rule.body : channel === 'sms' ? rule.text : rule.message) + reference;
  const codeSms = channel === 'sms' && ['account_claim', 'certificateCode'].includes(rule.id);
  const body = codeSms ? content.normalize('NFD').replace(/[\u0300-\u036f]/g, '') +
    (data.codeHost ? '\n\n@' + data.codeHost + ' #123456' : '') : content;
  const inputStyle = 'mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm font-normal text-ink focus:outline-focus';

  function restore() {
    const next = { ...rule };
    for (const key of keys) next[key] = original[key];
    change(next);
  }

  return (
    <section className="border-t border-line bg-ground p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-line bg-surface p-1">
          {available.map(key => (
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
            const error = issue(rule[key], key, template);
            const props = {
              id: 'template-' + key, className: inputStyle, maxLength: data.limits[key], value: rule[key],
              'aria-invalid': Boolean(error),
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change({ ...rule, [key]: e.target.value }),
            };
            return <div key={key} className="text-sm">
              <label htmlFor={props.id} className="font-semibold">{fields[key]}</label>
              <span className="float-right text-xs text-ink-soft">{rule[key].length} / {data.limits[key]}</span>
              {key === 'title' || key === 'subject' ? <input {...props}/> : <textarea {...props} rows={channel === 'email' ? 6 : 3}/>}
              <div className="mt-1 flex flex-wrap gap-1">
                {template?.tokens[key]?.map(token => <button key={token} type="button"
                  className="rounded-md bg-brand-100 px-2 py-1 text-xs font-medium text-brand-ink"
                  onClick={() => {
                    const el = document.getElementById(props.id) as HTMLInputElement | HTMLTextAreaElement;
                    const start = el.selectionStart ?? el.value.length;
                    const next = el.value.slice(0, start) + '{' + token + '}' + el.value.slice(el.selectionEnd ?? start);
                    if (next.length <= props.maxLength) {
                      change({ ...rule, [key]: next });
                      requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length + 2, start + token.length + 2); });
                    }
                  }}>{'{' + token + '}'}{template.required?.[key]?.includes(token) && ' *'}</button>)}
              </div>
              {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
            </div>;
          })}
          <p className="text-xs leading-5 text-ink-soft">{template && keys.some(key => template.tokens[key]?.length)
            ? 'Apăsați o variabilă pentru a o insera.' : 'Evitați numele și datele personale.'}
            {keys.some(key => template?.required?.[key]?.length) && ' * obligatorie.'}
            {channel === 'sms' && ' Segmente SMS estimate: ' + smsLength(body).segments + '.'}
            {channel === 'email' && url && ' Linkul se adaugă automat.'}</p>
        </div>
        <div className="min-w-0 rounded-xl bg-brand-100 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-brand-ink"><Icon size={16}/> Previzualizare {names[channel]}</div>
          <div className="whitespace-pre-wrap rounded-xl bg-surface p-4 text-sm leading-6 shadow-sm [overflow-wrap:anywhere]">
            {channel !== 'sms' && title && <strong className="block">{render(title)}</strong>}
            {body}
            {channel === 'email' && <>
              {url && <div className="text-brand-ink underline">{url}</div>}
              {showFooter && <p className="mt-3 text-xs text-ink-soft">{footer}</p>}
            </>}
          </div>
          {!rule[channel] && <p className="mt-3 text-xs text-ink-soft">Canal oprit pentru acest eveniment. Puteți edita șablonul.</p>}
        </div>
      </div>
    </section>
  );
}
