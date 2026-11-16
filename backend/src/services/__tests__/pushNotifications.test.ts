import { beforeEach, describe, expect, it, vi } from 'vitest';

const { sendToPermission } = vi.hoisted(() => ({ sendToPermission: vi.fn().mockResolvedValue(undefined) }));

vi.mock('../PushService', () => ({
  PushService: class {
    sendToPermission = sendToPermission;
  },
}));

import { pushNotifications } from '../pushNotifications';

describe('pushNotifications.accountClaimRequested', () => {
  beforeEach(() => {
    sendToPermission.mockClear();
    vi.useFakeTimers();
  });

  it('tells the approvers, with no name, and links to the activation requests', () => {
    vi.setSystemTime(new Date('2026-11-16T10:00:00Z'));
    pushNotifications.accountClaimRequested();

    expect(sendToPermission).toHaveBeenCalledWith('approve_account_claims', {
      title: 'Cerere nouă de activare cont',
      body: 'A sosit o cerere nouă de activare a contului. Apăsați pentru a o vedea.',
      url: '/dashboard/account-claims',
      tag: 'account-claims',
    });
  });

  it('sends at most one notification a minute', () => {
    vi.setSystemTime(new Date('2026-11-16T11:00:00Z'));
    pushNotifications.accountClaimRequested();
    pushNotifications.accountClaimRequested();
    expect(sendToPermission).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-11-16T11:01:01Z'));
    pushNotifications.accountClaimRequested();
    expect(sendToPermission).toHaveBeenCalledTimes(2);
  });
});
