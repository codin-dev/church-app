import { vi } from 'vitest';
import { queue } from '../../repositories/NotificationQueueRepository';
import { PushSubscriptionRepository } from '../../repositories/PushSubscriptionRepository';
import type { Delivery } from '../notifications/delivery';

export function captureQueue() {
  vi.spyOn(PushSubscriptionRepository.prototype, 'findByUserIds').mockImplementation(async ids =>
    ids.map(id => ({ id, user_id: id, endpoint: '', auth: '', p256dh: '' })));
  const enqueue = vi.spyOn(queue, 'enqueue').mockResolvedValue(undefined);
  const channel = (name: Delivery['channel']) => enqueue.mock.calls.filter(([job]) => job.channel === name);
  return { enqueue, channel };
}
