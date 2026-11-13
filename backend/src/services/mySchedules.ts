/** One date a member serves on, as shown on their own page and in their notifications. */
export type MyScheduleEntry = { date: string; service: string; kind: 'preaching' | 'singing'; role: string };

/** A singing slot that may involve the member, and how. */
export type SingingCandidateRow = {
  slot_id: number;
  slot_date: string;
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
    bySlot.set(row.slot_id, { date: row.slot_date, service: row.service_label, kind: 'singing', role: `Cântări – ${row.group_name}` });
  }
  return sortEntries([...bySlot.values()]);
}
