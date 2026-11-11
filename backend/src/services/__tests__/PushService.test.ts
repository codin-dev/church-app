import { beforeEach, describe, expect, it, vi } from 'vitest';

const { repo, sendNotification, webPushConfig, vapid } = vi.hoisted(() => ({
  repo: {
    upsert: vi.fn(),
    deleteForUser: vi.fn(),
    deleteByEndpoints: vi.fn(),
    findByUserIds: vi.fn(),
    findUserIdsWithPermission: vi.fn(),
    findUserIdsByMemberIds: vi.fn(),
  },
  sendNotification: vi.fn(),
  webPushConfig: { subject: 'mailto:test@local.test' },
  vapid: { keys: null as null | { publicKey: string; privateKey: string } },
}));

vi.mock('../vapidKeys', () => ({ currentVapidKeys: () => vapid.keys }));
vi.mock('../../config/env', () => ({ config: { webPush: webPushConfig } }));
vi.mock('../../repositories/PushSubscriptionRepository', () => ({
  PushSubscriptionRepository: class { constructor() { return repo; } },
}));
vi.mock('web-push', () => {
  class WebPushError extends Error {
    constructor(public statusCode: number) { super('push failed'); }
  }
  return { default: { setVapidDetails: vi.fn(), sendNotification }, WebPushError };
});

import { WebPushError } from 'web-push';
import { PushService } from '../PushService';

const keys = { p256dh: 'p256dh-key', auth: 'auth-key' };

describe('PushService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vapid.keys = { publicKey: 'public-key', privateKey: 'private-key' };
  });

  it('accepts subscriptions only from browser push services', async () => {
    const service = new PushService();
    await service.subscribe(7, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys }, 'UA');
    await service.subscribe(7, { endpoint: 'https://web.push.apple.com/QW', keys }, undefined);
    expect(repo.upsert).toHaveBeenCalledTimes(2);

    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://evil.example/push', 'https://fcm.googleapis.com.evil.example/x', 'http://localhost:3000/']) {
      await expect(service.subscribe(7, { endpoint, keys }, 'UA')).rejects.toThrow('nu este valid');
    }
    expect(repo.upsert).toHaveBeenCalledTimes(2);
  });

  it('counts reached accounts and removes expired devices', async () => {
    repo.findByUserIds.mockResolvedValue([
      { id: 1, user_id: 10, endpoint: 'https://fcm.googleapis.com/a', ...keys },
      { id: 2, user_id: 10, endpoint: 'https://fcm.googleapis.com/b', ...keys },
      { id: 3, user_id: 11, endpoint: 'https://fcm.googleapis.com/c', ...keys },
    ]);
    sendNotification
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new (WebPushError as any)(410));

    const result = await new PushService().sendToUsers([10, 11, 10], { title: 'T', body: 'B', url: 'https://evil.example' });

    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(repo.findByUserIds).toHaveBeenCalledWith([10, 11]);
    expect(repo.deleteByEndpoints).toHaveBeenCalledWith(['https://fcm.googleapis.com/c']);
    expect(JSON.parse(sendNotification.mock.calls[0][1]).url).toBe('/dashboard');
  });

  it('does nothing when the server has no VAPID keys', async () => {
    vapid.keys = null;
    const service = new PushService();
    expect(service.getPublicKey()).toBeNull();
    expect(await service.sendToPermission('approve_certificates', { title: 'T', body: 'B' })).toEqual({ sent: 0, failed: 0 });
    expect(repo.findUserIdsWithPermission).not.toHaveBeenCalled();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
