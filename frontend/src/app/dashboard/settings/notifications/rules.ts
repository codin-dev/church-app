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
  defaults: Rule[];
  limits: Record<Field, number>;
  events: { id: string; label: string; url: string; category: string; canPush: boolean }[];
  footer: string;
};

export function firstInvalid(data: AlertData) {
  for (const rule of data.rules) {
    for (const channel of channels) {
      const field = channelFields[channel].find(key => !rule[key].trim() || rule[key].length > data.limits[key]);
      if (field) return { id: rule.id, channel, field };
    }
  }
}
