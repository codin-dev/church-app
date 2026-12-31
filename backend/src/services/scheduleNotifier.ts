import { NotificationRecipientsRepository } from '../repositories/NotificationRecipientsRepository';
import { ScheduleNotificationRepository } from '../repositories/ScheduleNotificationRepository';
import { isModuleOn } from '../modules/moduleState';
import { dispatch } from './notifications/dispatch';
import { readRules } from './notifications/rules';
import { localNow } from './agendaDates';
import { emailFor, pushFor, smsFor } from './scheduleMessages';
import { createReconciler, MemberChange, ScheduleChangeSender, ScheduleKind } from './scheduleReconcile';

export function createScheduleNotifier(deps: {
  recipients: Pick<NotificationRecipientsRepository, 'forMembers'>;
  settings: typeof readRules;
  send: typeof dispatch;
}): ScheduleChangeSender {
  return {
    async send(kind: ScheduleKind, changes: MemberChange[], firstPublishFor: Set<number>) {
      if (!changes.length) return;
      const { rules } = await deps.settings();
      const recipients = await deps.recipients.forMembers(changes.map(item => item.memberId));
      for (const change of changes) {
        const recipient = recipients.get(change.memberId);
        if (!recipient) continue;
        const first = firstPublishFor.has(change.memberId) && !change.removed.length;
        const rule = rules.find(row => row.id === (first ? kind : 'scheduleChange'))!;
        const push = pushFor(kind, change, first, rules);
        const email = emailFor(kind, change, first, rules);
        const people = recipient.accounts.map(account => ({
          id: account.userId, push: account.push_on, email: account.email_on ? account.email : null,
          phone: account.sms_on ? recipient.phone : null,
        }));
        await deps.send({ ...rule, title: push.title, body: push.body, subject: email.subject,
          message: email.text, text: first ? smsFor([change], rule.text) : rule.text }, people, {
          memberId: recipient.memberId, path: push.url, tag: push.tag, change: first ? undefined : change,
          footer: rules.find(item => item.id === 'footer')!.message,
        });
      }
    },
  };
}

export const scheduleNotifier = createScheduleNotifier({
  recipients: new NotificationRecipientsRepository(), settings: readRules, send: dispatch,
});

/** The wired reconciler the schedule services call. */
export const scheduleReconciler = createReconciler({
  repository: new ScheduleNotificationRepository(),
  notifier: scheduleNotifier,
  today: () => localNow().date,
  moduleOn: isModuleOn,
});
