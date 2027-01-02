export const channels = ['push', 'email', 'sms'] as const;
export type Channel = typeof channels[number];
export const names = { push: 'Push', email: 'Email', sms: 'SMS' };
export const fields = { title: 'Titlu', body: 'Mesaj push', subject: 'Subiect', message: 'Mesaj email', text: 'Mesaj SMS' };
export type Field = keyof typeof fields;
export const channelFields: Record<Channel, Field[]> = {
  push: ['title', 'body'], email: ['subject', 'message'], sms: ['text'],
};
export type Rule = { id: string } & Record<Channel, boolean> & Record<Field, string>;
export type Settings = { rules: Rule[]; group: boolean };
export type AlertData = Settings & {
  codeHost?: string | null;
  templates?: Template[];
  defaults: Rule[];
  limits: Record<Field, number>;
  events: { id: string; label: string; url: string; category: string; canPush: boolean }[];
  footer: string;
};

export function firstInvalid(data: AlertData) {
  for (const rule of data.rules) {
    for (const channel of channels) {
      const template = data.templates?.find(item => item.id === rule.id);
      const field = editableFields(channel, template).find(key => issue(rule[key], key, template) || rule[key].length > data.limits[key]);
      if (field) return { id: rule.id, channel, field };
    }
  }
}

export const sections = {
  staff: 'Responsabili', applicant: 'Solicitant', schedule: 'Programări',
  agenda: 'Agendă', auth: 'Autentificare', other: 'Alte mesaje',
};
export type Section = keyof typeof sections;
export type Template = {
  id: string;
  section: Section;
  locked: boolean;
  url?: string;
  channels: Channel[];
  label: string;
  tokens: Partial<Record<Field, string[]>>;
  required?: Partial<Record<Field, string[]>>;
};

export const examples: Record<string, string> = {
  church: 'Biserica Exemplu', name: 'Ana', validity: '10 minute', code: '123456',
  link: 'https://exemplu.ro/login', actor: 'Ana', event: 'Întâlnire', when: 'duminică, 6 decembrie · 10:00',
  count: '2', events: '10:00 – Întâlnire\n14:00 – Repetiție', title: 'Anunț', content: 'Vă așteptăm duminică.',
  summary: 'Predică – duminică, 6 decembrie (Dimineața)', changes: 'Ați fost programat:\n- Predică, duminică, 6 decembrie (Dimineața)',
  date: 'Predica, duminica 6 dec., Dimineata', change: 'Programarea s-a schimbat',
};

export function preview(id: string, value: string) {
  const values = { ...examples };
  if (id === 'reset' || id === 'invite') {
    values.validity = id === 'reset' ? '1 oră' : '7 zile';
    values.link = 'https://exemplu.ro/reset-password?token=exemplu';
  }
  if (id === 'availabilityConflict') values.summary = 'Ana Exemplu nu poate participa la cântări pe 06.12.2027.';
  if (id === 'singing') {
    for (const key of ['date', 'summary', 'changes']) values[key] = values[key].replace(/Predic[ăa]/, 'Cântări');
  }
  return value.replace(/\{([a-z]+)\}/g, (original, key) => Object.hasOwn(values, key) ? values[key] : original);
}

export function editableFields(channel: Channel, template?: Template) {
  return channelFields[channel].filter(key => !template || template.tokens[key] !== undefined);
}

export function issue(value: string, field: Field, template?: Template) {
  if (!value.trim()) return 'Completați textul șablonului.';
  if (!template) return '';
  const required = template.required?.[field] ?? [];
  const missing = required.find(key => !value.includes('{' + key + '}'));
  if (missing) return 'Adăugați variabila obligatorie {' + missing + '}.';
  const rest = (template.tokens[field] ?? []).reduce((text, key) => text.replaceAll('{' + key + '}', ''), value);
  if (/[{}]/.test(rest)) return 'Folosiți doar variabilele afișate lângă câmp.';
  if (template.section === 'auth' && (/(https?:|www\.|@)/i.test(value) ||
      (value.includes('{link}') && (!/^\{link\}$/m.test(value) || value.split('{link}').length !== 2)))) return 'Folosiți doar {link}, pe o linie separată.';
  return '';
}
