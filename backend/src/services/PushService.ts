import { DeliveryRejected } from '../utils/deliveryError';
import webpush, { WebPushError } from 'web-push';
import { config } from '../config/env';
import { currentVapidKeys } from './vapidKeys';
import { PushSubscriptionRepository } from '../repositories/PushSubscriptionRepository';
import { ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';

export interface PushMessage {
  title: string;
  body: string;
  /** App path opened when the notification is tapped, e.g. /dashboard/requests. */
  url?: string;
  /** Notifications with the same tag replace each other instead of piling up. */
  tag?: string;
}

export interface PushDelivery {
  /** Accounts that received the notification on at least one device. */
  sent: number;
  /** Devices the push service refused (expired ones are removed). */
  failed: number;
}

export interface PushSubscriptionInput {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
}

// Browsers' push services. Only these may be called, so a client can't make the server
// send requests to arbitrary addresses.
const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
];

const logger = new Logger('PushService');
let vapidSubject: string | null = null;
let vapidPublicKey: string | null = null;

export function isPushConfigured(): boolean {
  return currentVapidKeys() !== null;
}

function ensureVapid(): boolean {
  const keys = currentVapidKeys();
  if (!keys) return false;
  const subject = config.webPush.subject; // follows the saved domain, so set again when it changes
  if (vapidSubject !== subject || vapidPublicKey !== keys.publicKey) {
    webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
    vapidSubject = subject;
    vapidPublicKey = keys.publicKey;
  }
  return true;
}

function isAllowedEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' &&
      PUSH_SERVICE_HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

export class PushService {
  private repository = new PushSubscriptionRepository();

  getPublicKey(): string | null {
    return currentVapidKeys()?.publicKey ?? null;
  }

  async subscribe(userId: number, input: PushSubscriptionInput, userAgent: string | undefined): Promise<void> {
    const { endpoint } = input;
    const p256dh = input.keys?.p256dh;
    const auth = input.keys?.auth;
    if (typeof endpoint !== 'string' || endpoint.length > 1000 || !isAllowedEndpoint(endpoint) ||
        typeof p256dh !== 'string' || p256dh.length > 200 ||
        typeof auth !== 'string' || auth.length > 100) {
      throw new ValidationError('Abonamentul la notificări nu este valid.');
    }
    await this.repository.upsert(userId, endpoint, p256dh, auth, userAgent?.slice(0, 500) || null);
  }

  async unsubscribe(userId: number, endpoint: unknown): Promise<void> {
    if (typeof endpoint !== 'string') throw new ValidationError('Abonamentul la notificări nu este valid.');
    await this.repository.deleteForUser(userId, endpoint);
  }

  async sendToUsers(userIds: number[], message: PushMessage, deviceId?: number): Promise<PushDelivery> {
    if (!ensureVapid()) return { sent: 0, failed: 0 };
    const subscriptions = (await this.repository.findByUserIds([...new Set(userIds)]))
      .filter(device => deviceId === undefined || device.id === deviceId);
    const payload = JSON.stringify({
      title: message.title.slice(0, 100),
      body: message.body.slice(0, 300),
      url: message.url?.startsWith('/') ? message.url : '/dashboard',
      tag: message.tag,
    });

    const reached = new Set<number>();
    const expired: string[] = [];
    let failed = 0;
    const results = await Promise.allSettled(subscriptions.map(subscription =>
      webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        payload,
        { TTL: 24 * 60 * 60, urgency: 'normal', timeout: 30000 }
      )
    ));
    results.forEach((result, index) => {
      const subscription = subscriptions[index];
      if (result.status === 'fulfilled') {
        reached.add(subscription.user_id);
        return;
      }
      failed++;
      const statusCode = result.reason instanceof WebPushError ? result.reason.statusCode : undefined;
      if (statusCode === 404 || statusCode === 410) expired.push(subscription.endpoint);
      else {
        logger.warn('Push delivery failed', { statusCode, userId: subscription.user_id });
        if (deviceId !== undefined) {
          if (statusCode && statusCode >= 400 && statusCode < 500 && statusCode !== 408) throw new DeliveryRejected();
          throw new Error('Temporary push delivery failure');
        }
      }
    });
    await this.repository.deleteByEndpoints(expired);
    return { sent: reached.size, failed };
  }

  /** exceptUserId leaves out the person who caused the message. */
  async sendToPermission(permission: string, message: PushMessage, exceptUserId?: number): Promise<PushDelivery> {
    if (!isPushConfigured()) return { sent: 0, failed: 0 };
    const userIds = await this.repository.findUserIdsWithPermission(permission);
    return this.sendToUsers(userIds.filter(id => id !== exceptUserId), message);
  }

  /** Sends each member their own message (all accounts linked to that member). */
  async sendToMembers(messages: Map<number, PushMessage>): Promise<void> {
    if (!isPushConfigured() || messages.size === 0) return;
    const usersByMember = await this.repository.findUserIdsByMemberIds([...messages.keys()]);
    await Promise.all([...messages].map(([memberId, message]) =>
      this.sendToUsers(usersByMember.get(memberId) || [], message)
    ));
  }
}
