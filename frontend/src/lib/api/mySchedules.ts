import { api } from '../api';
import type { MyScheduleEntry } from '../mySchedules';

export const mySchedulesApi = {
  /** The logged-in person's own upcoming dates in published schedules. */
  async list(): Promise<MyScheduleEntry[]> {
    const response = await api.get<MyScheduleEntry[]>('/profile/me/schedules');
    return response.success && response.data ? response.data : [];
  },
};
