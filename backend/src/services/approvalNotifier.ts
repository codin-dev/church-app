import { isPlaceholderEmail } from '../access/format';
import { hasEmailFormat } from '../utils/emailFormat';
import { applicantEvents, Stage } from './applicantEvents';
import { mayConfirmTo, mayTextTo } from '../utils/confirmationEmailGate';
import type { CertificateRequest } from '../repositories/CertificateRepository';
import type { RegistrationRequest, BaptismRequest } from '../types';
import { ApprovalAlertRepository, Approver } from '../repositories/ApprovalAlertRepository';
import { Logger } from '../utils/logger';
import { normalizePhoneNumber } from '../utils/phoneValidator';
import { smsService } from '../utils/smsService';
import { ApprovalAlertSettings } from './ApprovalAlertSettings';
import { EventId, events, Rule } from './approvalRules';
import { EmailService } from './EmailService';
import { PushService } from './PushService';

const logger = new Logger('ApprovalNotifier');

interface Dependencies {
  settings: Pick<ApprovalAlertSettings, 'read' | 'url'>;
  recipients: Pick<ApprovalAlertRepository, 'approvers' | 'requester'>;
  push: Pick<PushService, 'sendToUsers'>;
  email: Pick<EmailService, 'sendNotificationEmail' | 'sendRequestUpdate'>;
  sms: Pick<typeof smsService, 'sendMessage'>;
}

async function safely(channel: string, send: () => Promise<unknown>) {
  try {
    if (await send() === false) logger.warn('Approval notification unavailable', { channel });
  } catch {
    logger.error('Approval notification failed: ' + channel);
  }
}

export function createApprovalNotifier(deps: Dependencies) {
  const windows = new Map<EventId, { waiting: number }>();

  async function deliver(rule: Rule, people: Approver[], path: string, count = 1, reference = '') {
    if (!rule.push && !rule.email && !rule.sms) return;

    const prefix = count > 1 ? '(' + count + ') ' : '';
    const jobs: Promise<void>[] = [];
    const ids = people.filter(person => person.push).map(person => person.id);
    if (rule.push && ids.length) {
      jobs.push(safely('push', () => deps.push.sendToUsers(ids, {
        title: rule.title, body: prefix + rule.body, url: path,
      })));
    }
    const emails = new Set<string>();
    const phones = new Set<string>();
    for (const person of people) {
      const address = person.email?.trim().toLowerCase();
      if (rule.email && address && hasEmailFormat(address) && !isPlaceholderEmail(address) && !emails.has(address)) {
        emails.add(address);
        jobs.push(safely('email', () => {
          const message = rule.message + reference + (path ? '\n' + deps.settings.url(path) : '');
          return path.startsWith('/dashboard/')
            ? deps.email.sendNotificationEmail(address, prefix + rule.subject, message)
            : deps.email.sendRequestUpdate(address, rule.subject, message);
        }));
      }
      const phone = normalizePhoneNumber(person.phone);
      if (rule.sms && phone && !phones.has(phone)) {
        phones.add(phone);
        jobs.push(safely('sms', () => deps.sms.sendMessage(phone, prefix + rule.text + reference)));
      }
    }
    await Promise.all(jobs);
  }

  // Send the first alert immediately. Recheck permissions and settings before flushing a burst.
  async function notify(id: EventId, count = 1): Promise<void> {
    const { group, rules } = await deps.settings.read();
    const rule = rules.find(item => item.id === id)!;
    if (group) {
      const current = windows.get(id);
      if (current) {
        current.waiting += count;
        return;
      }
      const window = { waiting: 0 };
      windows.set(id, window);
      setTimeout(() => {
        windows.delete(id);
        if (window.waiting) void safely(id, () => notify(id, window.waiting));
      }, 60_000).unref();
    }
    if (!rule.push && !rule.email && !rule.sms) return;
    const event = events.find(item => item.id === id)!;
    await deliver(rule, await deps.recipients.approvers(event.permission), event.path, count);
  }

  async function applicant(target: Applicant, stage: Stage) {
    const event = applicantEvents.find(item => item.id === target.form + '.' + stage)!;
    const rule = (await deps.settings.read()).rules.find(item => item.id === event.id)!;
    if (target.form === 'certificate') {
      if (target.userId) await deliver(rule, await deps.recipients.requester(target.userId), event.path);
      return;
    }
    const recipient: Approver = { id: 0, push: false, email: null, phone: null };
    let reference = '';
    if (target.form === 'registration' || target.form === 'baptism') {
      const row = target.row;
      const phone = 'phone' in row ? row.phone : row.phone_number;
      if (rule.email && row.email && (stage !== 'received' || await mayConfirmTo(target.form, row.email, row.id))) {
        recipient.email = row.email;
      }
      if (rule.sms && phone && (stage !== 'received' || await mayTextTo(target.form, phone, row.id))) {
        recipient.phone = phone;
      }
    } else if (target.form === 'account' || target.form === 'publicCertificate') {
      if (target.channel === 'email') recipient.email = target.contact;
      if (target.channel === 'phone') recipient.phone = target.contact;
      if (target.form === 'account' && stage === 'approved' && !recipient.email) recipient.email = target.login ?? null;
      if (target.form === 'publicCertificate') reference = ' #' + target.id;
    }
    await deliver(rule, [recipient], event.path, 1, reference);
  }

  return {
    notifyApprovers: (id: EventId) => safely(id, () => notify(id)),
    notifyApplicant: (target: Applicant, stage: Stage) => safely(target.form, () => applicant(target, stage)),
  };
}

type Applicant =
  | { form: 'registration'; row: RegistrationRequest }
  | { form: 'baptism'; row: BaptismRequest }
  | { form: 'certificate'; userId: number | null }
  | { form: 'account'; channel: 'email' | 'phone'; contact: string; login?: string }
  | { form: 'publicCertificate'; channel: 'email' | 'phone' | null; contact: string | null; id: number };

export function certificateApplicant(row: CertificateRequest): Applicant {
  return row.request_source === 'public'
    ? { form: 'publicCertificate', channel: row.applicant_contact_method, contact: row.applicant_contact, id: row.id }
    : { form: 'certificate', userId: row.requested_by };
}

export const { notifyApprovers, notifyApplicant } = createApprovalNotifier({
  settings: new ApprovalAlertSettings(),
  recipients: new ApprovalAlertRepository(),
  push: new PushService(),
  email: new EmailService(),
  sms: smsService,
});
