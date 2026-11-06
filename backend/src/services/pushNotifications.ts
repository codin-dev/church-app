import { PushMessage, PushService } from './PushService';
import { ScheduleRepository } from '../repositories/ScheduleRepository';
import { Logger } from '../utils/logger';

/**
 * Push notifications sent when something happens in the app.
 * Every function runs in the background: a failed notification never fails the action that caused it.
 */

const logger = new Logger('PushNotifications');
const pushService = new PushService();
const scheduleRepository = new ScheduleRepository();

const dayFormatter = new Intl.DateTimeFormat('ro-RO', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
});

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

function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return dayFormatter.format(new Date(Date.UTC(year, month - 1, day)));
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

  /** Tells every assigned member when they serve in a schedule that was just published. */
  schedulePublished(scheduleId: number): void {
    inBackground('schedulePublished', async () => {
      const assignments = await scheduleRepository.findAssignments(scheduleId);
      const byMember = new Map<number, string[]>();
      for (const slot of assignments) {
        const line = `${slot.role_type_name} – ${formatDay(slot.slot_date)} (${slot.service_label})`;
        byMember.set(slot.member_id, [...(byMember.get(slot.member_id) || []), line]);
      }
      const messages = new Map<number, PushMessage>();
      for (const [memberId, lines] of byMember) {
        const more = lines.length > 3 ? `\n…și încă ${lines.length - 3}` : '';
        messages.set(memberId, {
          title: 'Ați fost programat să slujiți',
          body: lines.slice(0, 3).join('\n') + more,
          url: '/dashboard',
          tag: `schedule-${scheduleId}`,
        });
      }
      await pushService.sendToMembers(messages);
    });
  },
};
