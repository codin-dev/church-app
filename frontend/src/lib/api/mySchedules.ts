import { api } from '../api';
import type { MyScheduleEntry, MyScheduleHistory } from '../mySchedules';

async function entries(path: string): Promise<MyScheduleEntry[]> {
  const response = await api.get<MyScheduleEntry[]>(path);
  return response.success && response.data ? response.data : [];
}

export const mySchedulesApi = {
  /** The logged-in person's own upcoming dates in published schedules, soonest first. */
  list: () => entries('/profile/me/schedules'),
  /** Their dates of the last three months (most recent first), and whether they ever served. */
  async history(): Promise<MyScheduleHistory> {
    const response = await api.get<MyScheduleHistory>('/profile/me/schedules/history');
    return response.success && response.data ? response.data : { past: [], servedBefore: false };
  },
};
