import { definition, templateIds, TemplateId, validateTemplate } from './notifications/catalog';
import { applicantEvents } from './applicantEvents';
import { ValidationError } from '../utils/errors';

export const events = [
  { id: 'account', label: 'Activare cont', permission: 'approve_account_claims', path: '/dashboard/account-claims',
    title: 'Cerere nouă de activare cont', body: 'O cerere de activare a contului așteaptă aprobarea.' },
  { id: 'registration', label: 'Înscriere în biserică', permission: 'approve_registrations', path: '/dashboard/registrations',
    title: 'Cerere nouă de înscriere', body: 'O cerere de înscriere în biserică așteaptă aprobarea.' },
  { id: 'certificate', label: 'Adeverință', permission: 'approve_certificates', path: '/dashboard/requests',
    title: 'Cerere nouă de adeverință', body: 'O cerere de adeverință așteaptă aprobarea.' },
  { id: 'baptism', label: 'Botez', permission: 'approve_baptism_requests', path: '/dashboard/baptism-requests',
    title: 'Cerere nouă de botez', body: 'O cerere de botez așteaptă aprobarea.' },
  { id: 'minutes', label: 'Proces-verbal nou', permission: 'approve_meeting_minutes', path: '/dashboard/meeting-minutes',
    title: 'Proces-verbal nou', body: 'Un proces-verbal a fost creat în stadiul de ciornă. Verificați-l înainte de aprobare.' },
] as const;

export type EventId = typeof events[number]['id'];
export const limits = { title: 100, body: 300, subject: 150, message: 2000, text: 320 };

type RuleId = TemplateId | EventId | typeof applicantEvents[number]['id'];
export type Rule = { id: RuleId; push: boolean; email: boolean; sms: boolean } & Record<keyof typeof limits, string>;

export const approvalDefaults: Rule[] = [
  ...events.map(({ id, title, body }) => ({
    id, push: id !== 'minutes', email: id !== 'minutes', sms: false,
    title, body, subject: title, message: body + '\n\nDeschideți lista pentru verificare:', text: body,
  })),
  ...applicantEvents.map(({ id, title, body, canPush, sms }) => ({
    id, push: canPush, email: true, sms, title, body, subject: title, message: body, text: body,
  })),
];

export const defaults: Rule[] = [...approvalDefaults, ...templateIds.map(id => {
  const { fields, enabled } = definition(id);
  return { id, push: enabled.includes('push'), email: enabled.includes('email'), sms: enabled.includes('sms'),
    title: '', body: '', subject: '', message: '', text: '', ...fields };
})];

function invalid(): never {
  throw new ValidationError('Verificați canalele și textele notificărilor. Completați toate câmpurile în limitele indicate.');
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

export function parseRules(input: unknown) {
  const { group, rules } = record(input);
  if (typeof group !== 'boolean' || !Array.isArray(rules) || rules.length !== defaults.length) invalid();
  return { group, rules: defaults.map(base => {
    const row = record(rules.find(item => item?.id === base.id));
    const rule = { ...base };
    const template = templateIds.find(id => id === base.id);
    for (const key of ['push', 'email', 'sms'] as const) {
      const value = row[key];
      if (typeof value !== 'boolean') invalid();
      rule[key] = value;
    }
    for (const key of Object.keys(limits) as Array<keyof typeof limits>) {
      if (template && !definition(template).fields[key]) continue;
      const value = row[key];
      if (typeof value !== 'string' || !value.trim() || value.length > limits[key]) invalid();
      if ((key === 'subject' || key === 'title') && /[\r\n]/.test(value)) invalid();
      rule[key] = value.trim();
    }
    if (template) validateTemplate(template, rule);
    if (rule.push && applicantEvents.some(item => item.id === rule.id && !item.canPush)) invalid();
    return rule;
  }) };
}
