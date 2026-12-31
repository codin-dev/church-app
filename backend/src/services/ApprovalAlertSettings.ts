import { applicantEvents } from './applicantEvents';
import { config } from '../config/env';
import { ALERT_KEY, ApprovalAlertRepository } from '../repositories/ApprovalAlertRepository';
import { defaults, events, limits, parseRules } from './approvalRules';
import { SettingsService } from './SettingsService';
import { NOTIFICATION_FOOTER } from './EmailService';

export class ApprovalAlertSettings {
  constructor(private repository = new ApprovalAlertRepository()) {}

  async read() {
    const saved = await this.repository.read();
    return saved ? parseRules(JSON.parse(saved)) : { group: true, rules: defaults };
  }

  async describe() {
    return {
      ...await this.read(), defaults, limits, footer: NOTIFICATION_FOOTER,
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
