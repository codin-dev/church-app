import { api } from '../api';
import type { MyScheduleEntry } from '../mySchedules';

async function entries(path: string): Promise<MyScheduleEntry[]> {
  const response = await api.get<MyScheduleEntry[]>(path);
  return response.success && response.data ? response.data : [];
}

export const mySchedulesApi = {
  /** The logged-in person's own upcoming dates in published schedules, soonest first. */
  list: () => entries('/profile/me/schedules'),
  /** Their dates of the last three months, most recent first. */
  listPast: () => entries('/profile/me/schedules/past'),
};
