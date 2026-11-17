import { PushService } from './PushService';
import { Logger } from '../utils/logger';

/**
 * Push notifications sent when something happens in the app.
 * Every function runs in the background: a failed notification never fails the action that caused it.
 */

const logger = new Logger('PushNotifications');
const pushService = new PushService();

function inBackground(name: string, task: () => Promise<unknown>): void {
  void task().catch(error => logger.error(`Push notification failed: ${name}`, error as Error));
}

// Requests can come from public forms: at most one "new request" push per kind per minute.
// The text is generic, so a burst still ends as one notification on the approvers' devices.
const REQUEST_PUSH_COOLDOWN_MS = 60 * 1000;
const lastRequestPush = new Map<string, number>();

function coolingDown(kind: string, now = Date.now()): boolean {
  const last = lastRequestPush.get(kind);
  if (last !== undefined && now - last < REQUEST_PUSH_COOLDOWN_MS) return true;
  lastRequestPush.set(kind, now);
  return false;
}

export const pushNotifications = {
  certificateRequested(): void {
    if (coolingDown('certificate')) return;
    inBackground('certificateRequested', () => pushService.sendToPermission('approve_certificates', {
      title: 'Cerere nouă de adeverință',
      body: 'A sosit o cerere nouă de adeverință. Apăsați pentru a o vedea.',
      url: '/dashboard/requests',
      tag: 'certificate-requests',
    }));
  },

  baptismRequested(): void {
    if (coolingDown('baptism')) return;
    // No names on lock screens: the details are in the app.
    inBackground('baptismRequested', () => pushService.sendToPermission('approve_baptism_requests', {
      title: 'Cerere nouă de botez',
      body: 'A sosit o cerere nouă de botez. Apăsați pentru a o vedea.',
      url: '/dashboard/baptism-requests',
      tag: 'baptism-requests',
    }));
  },

  accountClaimRequested(): void {
    if (coolingDown('account-claim')) return;
    inBackground('accountClaimRequested', () => pushService.sendToPermission('approve_account_claims', {
      title: 'Cerere nouă de activare cont',
      body: 'A sosit o cerere nouă de activare a contului. Apăsați pentru a o vedea.',
      url: '/dashboard/account-claims',
      tag: 'account-claims',
    }));
  },
};
