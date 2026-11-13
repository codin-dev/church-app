import { MySchedulesRepository } from '../repositories/MySchedulesRepository';
import { ModuleKey } from '../modules/modules';
import { isModuleOn } from '../modules/moduleState';
import { localNow } from './agendaDates';

/** One date a member serves on, as shown on their own page and in their notifications. */
export type MyScheduleEntry = {
  date: string;
  service: string;
  kind: 'preaching' | 'singing';
  /** What is shown: role type name or "Cântări – <group>". */
  role: string;
  /** Stable id behind the role (`rt:<role type id>` or `g:<group id>`), so renaming never looks like a change. */
  roleKey: string;
};

/** A singing slot that may involve the member, and how. */
export type SingingCandidateRow = {
  slot_id: number;
  slot_date: string;
  group_id: number;
  service_label: string;
  group_name: string;
  via: 'group' | 'replacement' | 'extra';
  is_floating: boolean;
  service_restriction: string | null;
  /** An override exists with this member as the original singer (replaced or removed). */
  overridden: boolean;
};

export function sortEntries(entries: MyScheduleEntry[]): MyScheduleEntry[] {
  return [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
}

/** Whether the member really sings in the slot: same rule as the singing schedule PDF. */
function sings(row: SingingCandidateRow): boolean {
  if (row.via !== 'group') return true;
  if (row.overridden) return false;
  return !(row.is_floating && row.service_restriction && row.service_restriction !== row.service_label);
}

export function toSingingEntries(rows: SingingCandidateRow[]): MyScheduleEntry[] {
  const bySlot = new Map<number, MyScheduleEntry>();
  for (const row of rows) {
    if (bySlot.has(row.slot_id) || !sings(row)) continue;
    bySlot.set(row.slot_id, { date: row.slot_date, service: row.service_label, kind: 'singing', role: `Cântări – ${row.group_name}`, roleKey: `g:${row.group_id}` });
  }
  return sortEntries([...bySlot.values()]);
}

type MySchedulesSource = Pick<MySchedulesRepository, 'memberIdForUser' | 'preachingEntries' | 'singingCandidates'>;

/** The caller's own upcoming dates; each part only while its module is on. */
export class MySchedulesService {
  constructor(
    private repository: MySchedulesSource = new MySchedulesRepository(),
    private moduleOn: (key: ModuleKey) => Promise<boolean> = isModuleOn,
  ) {}

  async list(userId: number, today: string = localNow().date): Promise<MyScheduleEntry[]> {
    const memberId = await this.repository.memberIdForUser(userId);
    if (memberId === null) return [];
    const [preaching, singing] = await Promise.all([
      (await this.moduleOn('schedules')) ? this.repository.preachingEntries(memberId, today) : [],
      (await this.moduleOn('songs')) ? this.repository.singingCandidates(memberId, today).then(toSingingEntries) : [],
    ]);
    return sortEntries([...preaching, ...singing]);
  }
}
