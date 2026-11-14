import { api } from '../api';
import type { NotificationChoices, NotificationPreferences } from '../notificationChoices';

export const notificationPreferencesApi = {
  async get(): Promise<NotificationPreferences | null> {
    const response = await api.get<NotificationPreferences>('/profile/me/notifications');
    return response.success && response.data ? response.data : null;
  },
  async save(choices: NotificationChoices): Promise<NotificationPreferences | null> {
    const response = await api.put<NotificationPreferences>('/profile/me/notifications', choices);
    return response.success && response.data ? response.data : null;
  },
};
