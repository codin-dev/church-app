import { siteHost } from '../utils/verificationMessages';
import { applicantEvents } from './applicantEvents';
import { config } from '../config/env';
import { ALERT_KEY, ApprovalAlertRepository } from '../repositories/ApprovalAlertRepository';
import { defaults, events, limits, parseRules } from './approvalRules';
import { SettingsService } from './SettingsService';
import { channelsLocked, definition, templateIds, variables } from './notifications/catalog';
import { readRules } from './notifications/rules';

export class ApprovalAlertSettings {
  constructor(private repository = new ApprovalAlertRepository()) {}

  async read() {
    return readRules(this.repository);
  }

  async describe() {
    const current = await this.read();
    return {
      ...current, defaults, limits, codeHost: siteHost(), footer: current.rules.find(item => item.id === 'footer')!.message,
      templates: templateIds.map(id => {
        const { label, section, channels, fields, required } = definition(id);
        const tokens = Object.fromEntries(Object.entries(fields).map(([field, value]) => [field, variables(value)]));
        const path = section === 'agenda' ? '/dashboard/agenda' : section === 'schedule' ? '/dashboard'
          : id === 'login' ? '/dashboard/profile' : '';
        return { id, label, section, channels, tokens, required, locked: channelsLocked(id), url: path ? this.url(path) : undefined };
      }),
      events: [
        ...events.map(({ id, label, path }) => ({ id, label, url: this.url(path), canPush: true, category: '' })),
        ...applicantEvents.map(({ id, label, path, category, canPush }) => ({
          id, label, category, canPush, url: path ? this.url(path) : '',
        })),
      ],
    };
  }

  url(path: string) {
    return new URL(path, config.publicUrl.frontendUrl).href;
  }

  async save(input: unknown, userId: number) {
    const value = parseRules(input);
    await new SettingsService().writeSettings({ [ALERT_KEY]: JSON.stringify(value) }, userId);
    return value;
  }
}
