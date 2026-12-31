import { queue } from '../../repositories/NotificationQueueRepository';
import { PushSubscriptionRepository } from '../../repositories/PushSubscriptionRepository';
import type { Approver } from '../../repositories/ApprovalAlertRepository';
import { isPlaceholderEmail } from '../../access/format';
import { hasEmailFormat } from '../../utils/emailFormat';
import { normalizePhoneNumber } from '../../utils/phoneValidator';
import { config } from '../../config/env';
import type { Rule } from '../approvalRules';
import type { MemberChange } from '../scheduleReconcile';
import type { PushMessage } from '../PushService';

export interface Destination {
  path?: string;
  tag?: string;
  permission?: string;
  memberId?: number;
  change?: MemberChange;
  delay?: number;
  footer?: string;
}

export async function queuePush(ids: number[], message: PushMessage, scope: Destination = {}, ruleId?: Rule['id']) {
  if (!ids.length) return 0;
  const devices = await new PushSubscriptionRepository().findByUserIds(ids);
  for (const device of devices) {
    await queue.enqueue({ channel: 'push', userId: device.user_id, deviceId: device.id,
      message, permission: scope.permission, memberId: scope.memberId, ruleId },
    scope.delay ? { delay: scope.delay, batch: ruleId + ':push:' + device.id } : {});
  }
  return new Set(devices.map(device => device.user_id)).size;
}

/** One job per actual destination. Contact details never appear in grouping keys. */
export async function dispatch(rule: Rule, people: Approver[], target: Destination) {
  const { path, tag, permission, memberId, delay, change, footer } = target;
  const emails = new Set<string>();
  const phones = new Set<string>();
  const jobs: Promise<unknown>[] = [];
  if (rule.push) {
    const ids = people.filter(person => person.push).map(person => person.id);
    jobs.push(queuePush(ids, { title: rule.title, body: rule.body, url: path, tag }, target, rule.id));
  }
  for (const person of people) {
    const scope = { userId: person.id || undefined, permission, memberId, ruleId: rule.id };
    const address = person.email?.trim().toLowerCase();
    if (rule.email && address && hasEmailFormat(address) && !isPlaceholderEmail(address) && !emails.has(address)) {
      emails.add(address);
      const text = rule.message + (path ? '\n' + new URL(path, config.publicUrl.frontendUrl).href : '') +
        (footer ? '\n\n' + footer : '');
      jobs.push(queue.enqueue({ ...scope, channel: 'email', to: address, subject: rule.subject, text },
        delay ? { delay, batch: rule.id + ':email:' + person.id } : {}));
    }
    const phone = normalizePhoneNumber(person.phone);
    if (rule.sms && phone && !phones.has(phone)) {
      phones.add(phone);
      jobs.push(queue.enqueue({ ...scope, channel: 'sms', to: phone, text: rule.text, change },
        change ? { delay: 300, batch: 'schedule:' + memberId } :
          delay ? { delay, batch: rule.id + ':sms:' + person.id } : {}));
    }
  }
  await Promise.all(jobs);
}
