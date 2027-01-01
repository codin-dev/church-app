import { DeliveryRejected } from '../../utils/deliveryError';
import { NotificationQueueRepository, queue } from '../../repositories/NotificationQueueRepository';
import { DeliveryEligibility } from '../../repositories/DeliveryEligibility';
import { smsService } from '../../utils/smsService';
import { challengeCode, verificationSms } from '../../utils/verificationMessages';
import { Logger } from '../../utils/logger';
import { EmailService } from '../EmailService';
import { PushService } from '../PushService';
import { SettingsService } from '../SettingsService';
import { smsFor } from '../scheduleMessages';
import { readRules } from './rules';
import type { Delivery } from './delivery';

const logger = new Logger('NotificationWorker');

export function createDeliveryHandler(deps: {
  email: Pick<EmailService, 'sendHtmlEmail' | 'sendRequestUpdate' | 'sendCertificateVerificationCode'>;
  push: Pick<PushService, 'sendToUsers' | 'getPublicKey'>;
  sms: Pick<typeof smsService, 'sendMessage' | 'sendVerificationCode'>;
  checks: DeliveryEligibility;
  settings: typeof readRules;
  church: () => Promise<string>;
}) {
  return async (batch: Delivery[], attempt: number, begin: () => Promise<void>) => {
    const job = batch[0];
    const { rules } = await deps.settings();
    if ('challenge' in job) {
      const row = await deps.checks.challenge(job.challenge, job.channel === 'sms', attempt > 1);
      if (!row) return;
      const code = challengeCode(row.code_seed);
      if (job.channel === 'email') {
        await begin();
        await deps.email.sendCertificateVerificationCode(row.contact, code, job.purpose);
      } else {
        const body = verificationSms(await deps.church(), code, job.purpose, rules);
        await begin();
        if (!await deps.sms.sendVerificationCode(row.contact, code, body)) throw new DeliveryRejected();
      }
      return;
    }
    if (job.ruleId && !rules.find(row => row.id === job.ruleId)?.[job.channel]) return;
    if (!await deps.checks.allowed(job)) return;
    // Deliveries queued before the privacy change may already contain rendered labels.
    const safeText = (text: string) => job.ruleId === 'singing' || job.ruleId === 'scheduleChange'
      ? text.replace(/(voce) (?:principal[ăa]|de fundal)(?!\p{L})/giu, '$1') : text;
    const prefix = batch.length > 1 ? '(' + batch.length + ') ' : '';
    switch (job.channel) {
      case 'push':
        if (!deps.push.getPublicKey()) throw new Error('Push unavailable');
        await begin();
        await deps.push.sendToUsers([job.userId], { ...job.message, body: prefix + safeText(job.message.body) }, job.deviceId);
        break;
      case 'email':
        await begin();
        if (job.html) await deps.email.sendHtmlEmail(job.to, job.subject, job.text, job.html);
        else await deps.email.sendRequestUpdate(job.to, prefix + job.subject, safeText(job.text));
        break;
      case 'sms': {
        const text = job.change ? smsFor(batch.flatMap(item => 'change' in item && item.change ? [item.change] : []), job.text)
          : prefix + job.text;
        if (!text) return;
        await begin();
        if (!await deps.sms.sendMessage(job.to, safeText(text))) throw new DeliveryRejected();
      }
    }
  };
}

export async function processOne(store: NotificationQueueRepository, deliver: ReturnType<typeof createDeliveryHandler>) {
  const lease = await store.take();
  if (!lease) return false;
  let started = false;
  try {
    await deliver(store.decode(lease), lease.attempts, async () => {
      started = true;
      if (!await store.beginDispatch(lease)) throw new Error('Lease expired');
    });
  } catch (error) {
    if (started && !(error instanceof DeliveryRejected)) {
      // The provider may have accepted the message. Keep the durable fence for review.
      logger.warn('Notification needs reconciliation', { id: lease.id });
      return true;
    }
    logger.warn('Notification delivery failed', { attempt: lease.attempts });
    await store.retry(lease);
    return true;
  }
  await store.complete(lease);
  return true;
}

export function startNotificationWorker() {
  const deliver = createDeliveryHandler({
    email: new EmailService(), push: new PushService(), sms: smsService, checks: new DeliveryEligibility(),
    settings: readRules, church: async () => (await new SettingsService().getChurchIdentity()).name,
  });
  let stopped = false;
  const poll = async () => {
    if (stopped) return;
    let more = false;
    try {
      more = await processOne(queue, deliver);
    } catch {
      logger.error('Notification queue unavailable');
    }
    if (!stopped) setTimeout(poll, more ? 25 : 1500).unref();
  };
  const clean = () => void queue.cleanup().catch(() => logger.error('Notification cleanup failed'));
  const cleanup = setInterval(clean, 60000);
  cleanup.unref();
  clean();
  for (let i = 0; i < 3; i++) void poll();
  return () => { stopped = true; clearInterval(cleanup); };
}
