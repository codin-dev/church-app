import { api } from '../api';
import { buildFilterBody, type CommunicationFilters } from '../communicationApi';

export interface PushDelivery {
  sent: number;
  failed: number;
}

export const pushApi = {
  getPublicKey: () => api.get<{ publicKey: string | null }>('/push/public-key'),
  subscribe: (subscription: PushSubscriptionJSON) => api.post('/push/subscriptions', subscription),
  unsubscribe: (endpoint: string) => api.post('/push/subscriptions/remove', { endpoint }),
  sendTest: () => api.post<PushDelivery>('/push/test', {}),
  countRecipients: (filters: CommunicationFilters) =>
    api.post<{ count: number }>('/communications/push/recipients', { filters: buildFilterBody(filters) }),
  sendBulk: (title: string, message: string, filters: CommunicationFilters) =>
    api.post<PushDelivery>('/communications/push', { title, message, filters: buildFilterBody(filters) }),
};
