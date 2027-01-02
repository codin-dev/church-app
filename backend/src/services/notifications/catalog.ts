import { ValidationError } from '../../utils/errors';

export type Channel = 'push' | 'email' | 'sms';
export type Field = 'title' | 'body' | 'subject' | 'message' | 'text';
type Template = {
  label: string;
  section: 'schedule' | 'agenda' | 'auth' | 'other';
  channels: Channel[];
  enabled: Channel[];
  fields: Partial<Record<Field, string>>;
  required?: Partial<Record<Field, string[]>>;
};

function schedule(label: string, title: string, subject: string, text: string): Template {
  return { section: 'schedule', label, channels: ['push','email','sms'], enabled: ['push','email','sms'],
    fields: { title, subject, body: '{summary}', message: 'Bună ziua,\n\n{changes}\n\nProgramările dumneavoastră se văd și pe pagina de start a aplicației.', text } };
}

function agenda(label: string, title: string, body: string): Template {
  return { section: 'agenda', label, channels: ['push','email','sms'], enabled: ['push'],
    fields: { title, subject: title, body, message: body, text: body } };
}

function auth(label: string, subject: string, message: string, required: string[] = []): Template {
  return { section: 'auth', label, channels: ['email'], enabled: ['email'], fields: { subject, message }, required: { message: required } };
}

function code(label: string, purpose: string): Template {
  return { section: 'auth', label, channels: ['email','sms'], enabled: ['email','sms'],
    fields: {
      subject: '{code} este codul pentru ' + purpose + ' - {church}',
      message: 'Bună ziua,\n\nCodul pentru ' + purpose + ' pe site-ul {church} este: {code}\n\nCodul este valabil {validity}. Nu îl comunica nimănui. Dacă nu ai cerut acest cod, ignoră mesajul.',
      text: '{church}: codul pentru ' + purpose + ' este {code}. Valabil {validity}. Nu il da nimanui.',
    }, required: { message: ['code','validity'], text: ['code','validity'] } };
}

const validity = '\n\nAcest link este valabil timp de {validity} și poate fi folosit o singură dată.';

export const catalog = {
  preaching: schedule('Predică și îndemn', 'Ați fost programat să slujiți', 'Programare: Predică și Îndemn', 'Programare: {date}. Detalii in aplicatie.'),
  singing: schedule('Cântări', 'Ați fost programat să slujiți', 'Programare: Cântări', 'Programare: {date}. Detalii in aplicatie.'),
  availabilityConflict: { section: 'schedule', label: 'Indisponibilitate după programare', channels: ['push','email','sms'], enabled: ['push','email','sms'],
    fields: { title: 'Indisponibilitate în programare', subject: 'Indisponibilitate în programare',
      body: '{summary} Verifică programarea.', message: '{summary} Verifică programarea:', text: '{summary} Verifică programarea în aplicație.' } },
  scheduleChange: schedule('Modificare sau anulare', 'S-a schimbat programarea dumneavoastră', 'Modificare în programare', '{change}: {date}. Detalii in aplicatie.'),
  created: agenda('Eveniment nou', 'Agenda: eveniment nou', '{actor} a adăugat: {event}\n{when}'),
  updated: agenda('Eveniment modificat', 'Agenda: eveniment modificat', '{actor} a modificat: {event}\n{when}'),
  deleted: agenda('Eveniment anulat', 'Agenda: eveniment anulat', '{actor} a anulat: {event}\n{when}'),
  reminder: agenda('Reamintire pentru mâine', 'Mâine în agendă ({count})', '{events}'),
  login: { section: 'auth', label: 'Autentificare reușită', channels: ['push','email','sms'], enabled: [],
    fields: { title: 'Autentificare nouă', subject: 'Autentificare nouă în cont',
      body: 'Dacă nu v-ați conectat, schimbați parola și contactați administratorul.',
      message: 'A avut loc o autentificare în contul dumneavoastră. Dacă nu v-ați conectat, schimbați parola și contactați administratorul.',
      text: 'Autentificare nouă în cont. Dacă nu v-ați conectat, schimbați parola și contactați administratorul.' } },
  account_claim: code('Cod de activare cont', 'activarea contului'),
  certificateCode: code('Cod pentru adeverință', 'cererea de adeverință'),
  welcome: auth('Cont creat', 'Bun venit la {church}', 'Bună {name},\n\nContul tău pentru portalul {church} a fost creat. Te poți autentifica aici:\n{link}', ['link']),
  changedPassword: auth('Parolă schimbată', 'Parola a fost schimbată - {church}', 'Bună {name},\n\nParola contului tău a fost schimbată. Dacă nu ai făcut această modificare, contactează imediat un administrator.'),
  reset: auth('Resetare parolă', 'Resetare Parolă - {church}', 'Bună {name},\n\nPentru a reseta parola, accesează următorul link:\n{link}' + validity + '\nDacă nu ai solicitat resetarea parolei, ignoră acest email.', ['link','validity']),
  invite: auth('Invitație în aplicație', 'Invitație în aplicația bisericii - {church}', 'Bună {name},\n\nȚi-am creat un cont în aplicația bisericii. Alege-ți o parolă aici:\n{link}' + validity + '\nDacă nu știi despre ce e vorba, ignoră acest email.', ['link','validity']),
  testEmail: { section: 'other', label: 'Test email', channels: ['email'], enabled: ['email'], fields: { subject: 'Test conexiune email', message: 'Configurarea email a fost testată cu succes.' } },
  testPush: { section: 'other', label: 'Test push', channels: ['push'], enabled: ['push'], fields: { title: 'Notificările funcționează', body: 'Veți primi aici anunțurile bisericii.' } },
  broadcast: { section: 'other', label: 'Comunicări în masă', channels: ['email','push'], enabled: ['email','push'],
    fields: { title: '{title}', body: '{content}', subject: '{title}', message: 'Bună, {name},\n\n{content}' },
    required: { title: ['title'], body: ['content'], subject: ['title'], message: ['content'] } },
  footer: { section: 'other', label: 'Nota despre preferințe', channels: ['email'], enabled: ['email'],
    fields: { message: 'Puteți schimba oricând cum primiți anunțurile din Profilul Meu → Notificări.' } },
} satisfies Record<string, Template>;

export type TemplateId = keyof typeof catalog;
export const templateIds = Object.keys(catalog) as TemplateId[];
export const definition = (id: TemplateId): Template => catalog[id];
export const variables = (text: string) => Array.from(new Set(Array.from(text.matchAll(/\{([a-z]+)\}/g), m => m[1])));
export function render(text: string, values: Record<string, string>) {
  return text.replace(/\{([a-z]+)\}/g, (_, key) => values[key] ?? '');
}

export function channelsLocked(id: TemplateId) {
  return id !== 'login' && ['auth', 'other'].includes(definition(id).section);
}

export function validateTemplate(id: TemplateId, rule: Record<Field, string> & Record<Channel, boolean>) {
  const { fields, channels, section, required } = definition(id);
  for (const channel of ['email','sms','push'] as const) {
    if ((!channels.includes(channel) && rule[channel]) || (channelsLocked(id) && channels.includes(channel) && !rule[channel])) {
      throw new ValidationError('Canal indisponibil sau obligatoriu.');
    }
  }
  for (const field of Object.keys(fields) as Field[]) {
    const allowed = variables(fields[field]!);
    const value = rule[field];
    const used = variables(value);
    if (used.some(key => !allowed.includes(key)) || /[{}]/.test(render(value, {})) ||
        required?.[field]?.some(key => !used.includes(key))) {
      throw new ValidationError('Verificați variabilele din șablon.');
    }
    if (section === 'auth' && (/(?:https?:|www\.|@)/i.test(value) ||
      (used.includes('link') && (!/^\{link\}$/m.test(value) || value.split('{link}').length !== 2)))) {
      throw new ValidationError('Folosiți doar linkul aplicației, pe o linie separată.');
    }
  }
}
