import type { AuditSource } from './actor';

/** Mirrored in frontend/src/lib/historyApi.ts — keep the names identical. */
export interface FieldChangeDto {
  /** Stable key, for React lists and tests */
  field: string;
  label: string;
  /** Already in words; null means the field was empty */
  from: string | null;
  to: string | null;
}

export interface HistoryEntryDto {
  /** The oldest audit row of the entry */
  id: number;
  actorName: string | null;
  source: AuditSource | null;
  text: string;
  changes: FieldChangeDto[];
  createdAt: string;
}

export interface HistoryPageDto {
  entries: HistoryEntryDto[];
  hasMore: boolean;
  /** Pass as `before` to load the next page; null when there is none */
  nextBefore: number | null;
}

type Change = { from: unknown; to: unknown };

export interface AuditRow {
  id: number | string;
  entity_type: 'member' | 'family' | 'song' | 'song_category';
  entity_id: number;
  action: string;
  actor_name: string | null;
  source: AuditSource | null;
  changes: Record<string, Change>;
  tx_id: number | string;
  created_at: Date;
}

/** Names of the records an entry refers to by id. */
export interface NameLookup {
  members: Map<number, string>;
  families: Map<number, string>;
  songCategories?: Map<number, string>;
}

/** Which record's page is showing the history: it changes how an entry is worded. */
export type HistoryView = 'member' | 'family' | 'song';

const MEMBER_FIELDS: Record<string, string> = {
  last_name: 'Nume',
  first_name: 'Prenume',
  full_name: 'Nume complet',
  birth_date: 'Data nașterii',
  gender: 'Gen',
  marital_status: 'Stare civilă',
  spouse_name: 'Nume soț/soție',
  spouse_religion: 'Religie soț/soție',
  email: 'Email',
  phone_number: 'Telefon',
  address_city: 'Localitate',
  address_street: 'Strada',
  address_street_no: 'Număr',
  address_block_no: 'Bloc',
  address_stairway: 'Scara',
  address_floor: 'Etaj',
  address_appartment_no: 'Apartament',
  is_registered_member: 'Membru înregistrat',
  member_since: 'Membru din',
  member_method: 'Mod de primire',
  baptism_date: 'Data botezului',
  baptised_by: 'Botezat de',
  baptism_church: 'Biserica botezului',
  church_position: 'Slujire',
  ministry_roles: 'Roluri în lucrare',
  member_status: 'Status',
  left_date: 'Data plecării',
  reason_for_leaving: 'Motivul plecării',
  transfer_to_church: 'Transferat la biserica',
  left_notes: 'Note la plecare',
  notes: 'Note',
  deleted: 'Șters',
};

const FAMILY_FIELDS: Record<string, string> = {
  family_name: 'Numele familiei',
  head_of_household_id: 'Cap de familie',
  marriage_date: 'Data căsătoriei',
};

const SONG_FIELDS: Record<string, string> = {
  title: 'Titlu',
  number: 'Număr',
  original_key: 'Tonalitate',
  tempo: 'Tempo',
  time_signature: 'Măsura',
  category_id: 'Categorie',
  author: 'Autor',
  copyright: 'Drepturi de autor',
  chordpro_source: 'Versuri și acorduri',
  notes: 'Note',
  deleted: 'Ștearsă',
};

const FIELDS_BY_ENTITY: Record<AuditRow['entity_type'], Record<string, string>> = {
  member: MEMBER_FIELDS,
  family: FAMILY_FIELDS,
  song: SONG_FIELDS,
  // Recorded, but no page shows a category's history yet
  song_category: {},
};

/** Long texts are compared line by line; only the lines that changed are shown. */
const TEXT_FIELDS = new Set(['chordpro_source']);

const LINK_LABEL = 'Legătură de familie';

const VALUE_LABELS: Record<string, Record<string, string>> = {
  gender: { M: 'Masculin', F: 'Feminin' },
  marital_status: { S: 'Necăsătorit/ă', M: 'Căsătorit/ă', W: 'Văduv/ă', D: 'Divorțat/ă' },
  member_method: { B: 'Botez', T: 'Transfer' },
  member_status: { active: 'Activ', transfer: 'Transferat', excluded: 'Exclus', deceased: 'Decedat', manual: 'Inactiv' },
};

const LINK_TYPES: Record<string, string> = { spouse: 'soț/soție', child: 'copil', parent: 'părinte' };

const SOURCE_TEXT: Record<AuditSource, string> = {
  profile: 'din profilul propriu',
  import: 'prin import',
  registration: 'la aprobarea cererii de înregistrare',
  account_claim: 'la activarea contului de către membru',
  phone_cleanup: 'la curățarea numerelor de telefon',
  diagnostics: 'din diagnosticarea datelor',
  certificate: 'la emiterea adeverinței de transfer',
  cascade_transfer: 'automat, odată cu transferul părintelui',
  family: 'din pagina familiei',
  church_servants: 'din lista slujitorilor',
  migration: 'la corectarea automată a datelor',
  ai_assistant: 'prin asistentul AI',
  registry: 'din registrul de intrare-ieșire',
};

const SONG_ACTIONS: Record<string, string> = {
  created: 'a adăugat cântarea',
  updated: 'a modificat cântarea',
  deleted: 'a șters cântarea',
  restored: 'a restaurat cântarea',
};

const MEMBER_ACTIONS: Record<string, string> = {
  created: 'a adăugat fișa',
  updated: 'a modificat fișa',
  status_changed: 'a schimbat statusul',
  deleted: 'a șters fișa',
  restored: 'a restaurat fișa',
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(T[\d:.]+)?$/;

export function formatValue(field: string, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'Da' : 'Nu';
  const text = String(value);
  const mapped = VALUE_LABELS[field]?.[text.trim()];
  if (mapped) return mapped;
  const date = ISO_DATE.exec(text);
  if (date) return `${date[3]}.${date[2]}.${date[1]}`;
  return text;
}

const memberName = (names: NameLookup, id: unknown, withId = false) => {
  if (id === null || id === undefined) return null;
  const name = names.members.get(Number(id));
  if (!name) return `membrul #${id}`;
  return withId ? `${name} (#${id})` : name;
};

const familyName = (names: NameLookup, id: unknown) =>
  names.families.get(Number(id)) ?? `#${id}`;

const categoryName = (names: NameLookup, id: unknown) =>
  id === null || id === undefined ? null : names.songCategories?.get(Number(id)) ?? `categoria #${id}`;

const lineCount = (text: string) => {
  const n = text.split('\n').length;
  return n === 1 ? '1 rând' : `${n} rânduri`;
};

/** Above this many line pairs the text is shown whole rather than compared line by line. */
const MAX_DIFF_CELLS = 250_000;

/**
 * The changed blocks of a long text: each block is the lines removed (before) and the lines
 * added in their place (after), labelled with where it sits in the new text.
 */
export function textChanges(key: string, label: string, from: unknown, to: unknown): FieldChangeDto[] {
  const before = typeof from === 'string' && from !== '' ? from : null;
  const after = typeof to === 'string' && to !== '' ? to : null;
  // A whole text added or removed is summed up; the record itself still holds it
  if (!before || !after) {
    return [{ field: key, label, from: before && lineCount(before), to: after && lineCount(after) }];
  }
  const a = before.split('\n');
  const b = after.split('\n');
  if (a.length * b.length > MAX_DIFF_CELLS) return [{ field: key, label, from: before, to: after }];

  // Longest common subsequence of lines, then walk it to find the changed blocks
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const blocks: FieldChangeDto[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; continue; }
    const startOld = i;
    const startNew = j;
    const removed: string[] = [];
    const added: string[] = [];
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) {
      if (j >= b.length || (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1])) removed.push(a[i++]);
      else added.push(b[j++]);
    }
    // Added or replaced lines are placed in the new text; lines only removed, in the old one
    const [first, count, suffix] = added.length
      ? [startNew + 1, added.length, '']
      : [startOld + 1, removed.length, removed.length > 1 ? ', șterse' : ', șters'];
    const where = (count > 1 ? `rândurile ${first}–${first + count - 1}` : `rândul ${first}`) + suffix;
    blocks.push({
      field: `${key}-${blocks.length}`,
      label: `${label}, ${where}`,
      from: removed.length ? removed.join('\n') : null,
      to: added.length ? added.join('\n') : null,
    });
  }
  return blocks;
}

/** "Familia Pop: Pop Ana — copil: Pop Dan", read the same way the family page shows the link. */
export function describeLink(link: Record<string, unknown> | null, names: NameLookup, withIds = false): string | null {
  if (!link) return null;
  const type = LINK_TYPES[String(link.relationship_type)] ?? String(link.relationship_type);
  let other = memberName(names, link.related_member_id, withIds);
  if (!other && link.non_member_spouse_name) {
    other = `${link.non_member_spouse_name} (nu e membru${link.non_member_spouse_is_alive === false ? ', decedat/ă' : ''})`;
  }
  return `Familia ${familyName(names, link.family_id)}: ${memberName(names, link.member_id, withIds)} — ${type}${other ? `: ${other}` : ''}`;
}

const TAG_LABEL = 'Etichetă';
const isTagRow = (row: AuditRow) => row.action.startsWith('tag_');

/** A tag deleted straight in the database (not through the app) leaves no name to show */
const DELETED_TAG = 'etichetă ștearsă';

function tagName(row: AuditRow): string {
  const tag = row.changes.tag ?? { from: null, to: null };
  return ((row.action === 'tag_added' ? tag.to : tag.from) as string | null) ?? DELETED_TAG;
}

/** «a pus eticheta „X”», «a scos eticheta „X”», or one phrase for several tags changed at once. */
function describeTags(tagRows: AuditRow[]): string {
  if (tagRows.length > 1) return 'a schimbat etichetele';
  const name = tagName(tagRows[0]);
  const tag = name === DELETED_TAG ? `o ${DELETED_TAG}` : `eticheta „${name}”`;
  return tagRows[0].action === 'tag_added' ? `a pus ${tag}` : `a scos ${tag}`;
}

const REQUEST_LABEL = 'Cerere de actualizare';
const isRequestRow = (row: AuditRow) => row.action === 'update_request_sent';
/** How a channel reads in the entry's sentence, and as a change value */
const CHANNEL_WORDS: Record<string, { inText: string; value: string }> = {
  sms: { inText: 'SMS', value: 'SMS' },
  email: { inText: 'email', value: 'Email' },
  whatsapp: { inText: 'WhatsApp', value: 'WhatsApp' },
};
const requestChannel = (row: AuditRow) => String(row.changes.channel?.to ?? '');

/** «a trimis cererea de actualizare a datelor pe SMS, email și WhatsApp», channels in the order they were recorded. */
function describeRequests(requestRows: AuditRow[]): string {
  const words = requestRows.map(row => CHANNEL_WORDS[requestChannel(row)]?.inText ?? requestChannel(row));
  const list = words.length > 1 ? `${words.slice(0, -1).join(', ')} și ${words.slice(-1)[0]}` : words[0];
  return `a trimis cererea de actualizare a datelor pe ${list}`;
}

function rowChanges(row: AuditRow, names: NameLookup): FieldChangeDto[] {
  const entries = Object.entries(row.changes ?? {});
  if (isRequestRow(row)) {
    const channel = requestChannel(row);
    return [{ field: `request-${row.id}`, label: REQUEST_LABEL, from: null, to: CHANNEL_WORDS[channel]?.value ?? channel }];
  }
  if (row.action.startsWith('tag_')) {
    const added = row.action === 'tag_added';
    return [{ field: `tag-${row.id}`, label: TAG_LABEL, from: added ? null : tagName(row), to: added ? tagName(row) : null }];
  }
  if (row.action.startsWith('link_')) {
    const link = row.changes.link ?? { from: null, to: null };
    const describeBoth = (withIds: boolean) => [
      describeLink(link.from as Record<string, unknown> | null, names, withIds),
      describeLink(link.to as Record<string, unknown> | null, names, withIds),
    ];
    let [from, to] = describeBoth(false);
    // Duplicates usually share a name: show which record is which when the words alone match
    if (from !== null && from === to) [from, to] = describeBoth(true);
    return [{ field: `link-${row.id}`, label: LINK_LABEL, from, to }];
  }

  const labels = FIELDS_BY_ENTITY[row.entity_type] ?? {};
  const order = Object.keys(labels);
  const rank = (field: string) => (order.includes(field) ? order.indexOf(field) : order.length);
  return entries
    // A deletion or restore says it in the text; the flag itself adds nothing
    .filter(([field]) => field !== 'deleted' || row.action === 'updated')
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .flatMap(([field, change]) => {
      const key = `${row.id}-${field}`;
      const label = labels[field] ?? field;
      if (TEXT_FIELDS.has(field)) return textChanges(key, label, change.from, change.to);
      const value = (v: unknown) =>
        field === 'head_of_household_id' ? memberName(names, v)
          : field === 'category_id' ? categoryName(names, v)
          : formatValue(field, v);
      return [{ field: key, label, from: value(change.from), to: value(change.to) }];
    });
}

function describe(rows: AuditRow[], view: HistoryView, names: NameLookup): string {
  const first = rows[0];
  const actor = first.actor_name
    ?? (first.source === 'account_claim' ? 'Membrul' : first.source === 'migration' ? 'Sistemul' : 'Autor necunoscut');
  const song = rows.find(r => r.entity_type === 'song');
  const member = rows.find(r => r.entity_type === 'member' && !r.action.startsWith('link_') && !isTagRow(r) && !isRequestRow(r));
  const family = rows.find(r => r.entity_type === 'family' && !r.action.startsWith('link_'));
  const tagRows = rows.filter(isTagRow);
  const requestRows = rows.filter(isRequestRow);
  let what: string;
  if (song) {
    what = SONG_ACTIONS[song.action] ?? 'a modificat cântarea';
  } else if (member) {
    what = MEMBER_ACTIONS[member.action] ?? 'a modificat fișa';
  } else if (requestRows.length > 0) {
    what = describeRequests(requestRows);
  } else if (tagRows.length === rows.length) {
    what = describeTags(tagRows);
  } else if (family) {
    const name = familyName(names, family.entity_id);
    what = family.action === 'created' ? `a creat familia ${name}`
      : family.action === 'deleted' ? `a șters familia ${name}`
      : `a modificat familia ${name}`;
  } else {
    what = view === 'family' ? 'a schimbat legăturile din familie' : 'a schimbat legăturile de familie';
    if (tagRows.length > 0) what += ' și etichetele';
  }
  const how = first.source ? SOURCE_TEXT[first.source] : undefined;
  return how ? `${actor} ${what} ${how}` : `${actor} ${what}`;
}

/** Ids the rows refer to, so the caller can look their names up in one go. */
export function referencedIds(rows: AuditRow[]): { memberIds: number[]; familyIds: number[]; categoryIds: number[] } {
  const members = new Set<number>();
  const families = new Set<number>();
  const categories = new Set<number>();
  const add = (set: Set<number>, v: unknown) => { if (v !== null && v !== undefined) set.add(Number(v)); };
  for (const row of rows) {
    if (row.entity_type === 'family') add(families, row.entity_id);
    add(categories, row.changes?.category_id?.from);
    add(categories, row.changes?.category_id?.to);
    add(members, row.changes?.head_of_household_id?.from);
    add(members, row.changes?.head_of_household_id?.to);
    for (const side of [row.changes?.link?.from, row.changes?.link?.to] as (Record<string, unknown> | null)[]) {
      if (!side) continue;
      add(families, side.family_id);
      add(members, side.member_id);
      add(members, side.related_member_id);
    }
  }
  return { memberIds: [...members], familyIds: [...families], categoryIds: [...categories] };
}

/**
 * Rows arrive newest first. Rows of one transaction become one entry: adding a child
 * writes the member and several links, and the reader sees that as a single action.
 */
export function toHistoryEntries(rows: AuditRow[], view: HistoryView, names: NameLookup): HistoryEntryDto[] {
  const groups = new Map<string, AuditRow[]>();
  for (const row of rows) {
    const key = entryKey(row);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map(group => {
    // Within an entry, read the changes in the order they were made
    const chronological = [...group].sort((a, b) => Number(a.id) - Number(b.id));
    return {
      id: Number(chronological[0].id),
      actorName: group[0].actor_name,
      source: group[0].source,
      text: describe(chronological, view, names),
      changes: chronological.flatMap(row => rowChanges(row, names)),
      createdAt: chronological[0].created_at.toISOString(),
    };
  });
}

/** One entry per transaction, as `toHistoryEntries` groups them. */
const entryKey = (row: AuditRow) => `${row.tx_id}|${row.source ?? ''}`;

/**
 * A page of at most `entryLimit` entries, from rows fetched `rowLimit + 1` at a time. Rows of
 * entries left for the next page are left out here too, along with every row above their
 * newest one when entries interleave, so the next page (`id < nextBefore`) neither skips nor
 * repeats anything.
 */
export function takeEntries(
  rows: AuditRow[], rowLimit: number, entryLimit: number
): { rows: AuditRow[]; hasMore: boolean; nextBefore: number | null } {
  const whole = trimToWholeTransactions(rows, rowLimit);
  const keys = [...new Set(whole.rows.map(entryKey))];
  if (keys.length <= entryLimit) return whole;
  const shown = new Set(keys.slice(0, entryLimit));
  const boundary = Math.max(...whole.rows.filter(row => !shown.has(entryKey(row))).map(row => Number(row.id)));
  return {
    rows: whole.rows.filter(row => shown.has(entryKey(row)) && Number(row.id) > boundary),
    hasMore: true,
    nextBefore: boundary + 1,
  };
}

/**
 * Rows of the transaction that continues on the next page stay for that page, together with
 * everything after its first row here: transactions written at the same time interleave their
 * ids, and the next page starts below the oldest row kept, so nothing is skipped or repeated.
 * A transaction larger than a page is the exception and is split.
 */
export function trimToWholeTransactions(
  rows: AuditRow[], pageSize: number
): { rows: AuditRow[]; hasMore: boolean; nextBefore: number | null } {
  if (rows.length <= pageSize) return { rows, hasMore: false, nextBefore: null };
  const page = rows.slice(0, pageSize);
  const cut = page.findIndex(row => row.tx_id === rows[pageSize].tx_id);
  const kept = cut > 0 ? page.slice(0, cut) : page;
  return { rows: kept, hasMore: true, nextBefore: Number(kept[kept.length - 1].id) };
}
