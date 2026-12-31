import { queue } from '../repositories/NotificationQueueRepository';
import { dispatch } from './notifications/dispatch';
import { applicantEvents, Stage } from './applicantEvents';
import { mayConfirmTo, mayTextTo } from '../utils/confirmationEmailGate';
import type { CertificateRequest } from '../repositories/CertificateRepository';
import type { RegistrationRequest, BaptismRequest } from '../types';
import { ApprovalAlertRepository, Approver } from '../repositories/ApprovalAlertRepository';
import { Logger } from '../utils/logger';
import { ApprovalAlertSettings } from './ApprovalAlertSettings';
import { EventId, events } from './approvalRules';

const logger = new Logger('ApprovalNotifier');

interface Dependencies {
  settings: Pick<ApprovalAlertSettings, 'read'>;
  recipients: Pick<ApprovalAlertRepository, 'approvers' | 'requester'>;
  send: typeof dispatch;
  window: (event: string) => Promise<number>;
}

async function safely(channel: string, send: () => Promise<unknown>) {
  try {
    await send();
  } catch {
    logger.error('Approval notification failed: ' + channel);
  }
}

export function createApprovalNotifier(deps: Dependencies) {
  async function notify(id: EventId) {
    const { group, rules } = await deps.settings.read();
    const rule = rules.find(item => item.id === id)!;
    if (!rule.push && !rule.email && !rule.sms) return;
    const { permission, path } = events.find(item => item.id === id)!;
    const delay = group ? await deps.window(id) : 0;
    await deps.send(rule, await deps.recipients.approvers(permission), {
      permission, path, delay, footer: rules.find(item => item.id === 'footer')!.message,
    });
  }

  async function applicant(target: Applicant, stage: Stage) {
    const event = applicantEvents.find(item => item.id === target.form + '.' + stage)!;
    const { rules } = await deps.settings.read();
    const rule = rules.find(item => item.id === event.id)!;
    if (target.form === 'certificate') {
      if (target.userId) await deps.send(rule, await deps.recipients.requester(target.userId), {
        path: event.path, footer: rules.find(item => item.id === 'footer')!.message,
      });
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
    await deps.send({ ...rule, text: rule.text + reference, message: rule.message + reference },
      [recipient], { path: event.path });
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
  send: dispatch, window: id => queue.window(id),
});
