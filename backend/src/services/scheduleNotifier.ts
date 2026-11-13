import { NotificationRecipientsRepository, Recipient } from '../repositories/NotificationRecipientsRepository';
import { ScheduleNotificationRepository } from '../repositories/ScheduleNotificationRepository';
import { isModuleOn } from '../modules/moduleState';
import { Logger } from '../utils/logger';
import { normalizePhoneNumber } from '../utils/phoneValidator';
import { smsService } from '../utils/smsService';
import { localNow } from './agendaDates';
import { EmailService } from './EmailService';
import { PushMessage, PushService } from './PushService';
import { emailFor, pushFor, smsFor } from './scheduleMessages';
import { createReconciler, MemberChange, ScheduleChangeSender, ScheduleKind } from './scheduleReconcile';

/** Change SMS wait this long per person and go out as one message (SMS cost credit). */
export const SMS_GROUPING_MS = 5 * 60 * 1000;

const logger = new Logger('ScheduleNotifier');

export type NotifierDeps = {
  recipients: Pick<NotificationRecipientsRepository, 'forMembers'>;
  email: Pick<EmailService, 'sendNotificationEmail'>;
  push: { sendToUsers(userIds: number[], message: PushMessage): Promise<unknown> };
  sms: { sendMessage(phoneNumber: string, message: string): Promise<boolean> };
};

async function safely(channel: string, task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch (error) {
    logger.error(`Schedule notification by ${channel} failed`, error as Error);
  }
}

export function createScheduleNotifier(deps: NotifierDeps) {
  const pending = new Map<number, { phone: string; changes: MemberChange[]; timer: NodeJS.Timeout }>();

  async function sendSms(phone: string, changes: MemberChange[]): Promise<void> {
    const text = smsFor(changes);
    if (text) await safely('SMS', () => deps.sms.sendMessage(phone, text));
  }

  function holdSms(memberId: number, phone: string, change: MemberChange): void {
    const waiting = pending.get(memberId);
    if (waiting) {
      waiting.changes.push(change);
      return;
    }
    const timer = setTimeout(() => {
      const due = pending.get(memberId);
      pending.delete(memberId);
      if (due) void sendSms(due.phone, due.changes);
    }, SMS_GROUPING_MS);
    timer.unref?.();
    pending.set(memberId, { phone, changes: [change], timer });
  }

  async function notifyOne(kind: ScheduleKind, change: MemberChange, recipient: Recipient, firstPublish: boolean): Promise<void> {
    const emails = new Map<string, string>();
    for (const account of recipient.accounts) {
      if (account.email_on && account.email) emails.set(account.email.trim().toLowerCase(), account.email.trim());
    }
    const { subject, text } = emailFor(kind, change, firstPublish);
    for (const address of emails.values()) await safely('email', () => deps.email.sendNotificationEmail(address, subject, text));

    const pushUsers = recipient.accounts.filter(account => account.push_on).map(account => account.userId);
    if (pushUsers.length > 0) await safely('push', () => deps.push.sendToUsers(pushUsers, pushFor(kind, change, firstPublish)));

    const phone = normalizePhoneNumber(recipient.phone);
    if (!phone || !recipient.accounts.some(account => account.sms_on)) return;
    if (firstPublish && change.removed.length === 0) await sendSms(phone, [change]);
    else holdSms(recipient.memberId, phone, change);
  }

  return {
    async send(kind: ScheduleKind, changes: MemberChange[], firstPublishFor: Set<number>): Promise<void> {
      if (changes.length === 0) return;
      let recipients: Map<number, Recipient>;
      try {
        recipients = await deps.recipients.forMembers(changes.map(change => change.memberId));
      } catch (error) {
        logger.error('Could not load notification recipients', error as Error);
        return;
      }
      for (const change of changes) {
        const recipient = recipients.get(change.memberId);
        if (recipient) await notifyOne(kind, change, recipient, firstPublishFor.has(change.memberId));
      }
    },

    /** Sends every held SMS now (tests, shutdown). */
    async flushPendingSms(): Promise<void> {
      const due = [...pending.values()];
      pending.clear();
      for (const item of due) {
        clearTimeout(item.timer);
        await sendSms(item.phone, item.changes);
      }
    },
  } satisfies ScheduleChangeSender & { flushPendingSms(): Promise<void> };
}

export const scheduleNotifier = createScheduleNotifier({
  recipients: new NotificationRecipientsRepository(),
  email: new EmailService(),
  push: new PushService(),
  sms: smsService,
});

/** The wired reconciler the schedule services call. */
export const scheduleReconciler = createReconciler({
  repository: new ScheduleNotificationRepository(),
  notifier: scheduleNotifier,
  today: () => localNow().date,
  moduleOn: isModuleOn,
});
