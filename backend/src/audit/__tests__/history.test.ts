import { describe, expect, it } from 'vitest';
import {
  AuditRow, describeLink, formatValue, NameLookup, referencedIds, takeEntries, textChanges, toHistoryEntries, trimToWholeTransactions,
} from '../history';

const names: NameLookup = {
  members: new Map([[1, 'Pop Ana'], [2, 'Pop Dan'], [3, 'Pop Ion']]),
  families: new Map([[7, 'Pop']]),
};

const row = (overrides: Partial<AuditRow>): AuditRow => ({
  id: 1,
  entity_type: 'member',
  entity_id: 2,
  action: 'updated',
  actor_name: 'Secretar',
  source: null,
  changes: {},
  tx_id: 100,
  created_at: new Date('2026-10-18T08:00:00Z'),
  ...overrides,
});

const link = (relationship_type: string, member_id: number, related_member_id: number | null) => ({
  family_id: 7, member_id, relationship_type, related_member_id,
  non_member_spouse_name: null, non_member_spouse_is_alive: true,
});

describe('history values', () => {
  it('turns codes, booleans and dates into words', () => {
    expect(formatValue('gender', 'F')).toBe('Feminin');
    expect(formatValue('member_status', 'manual')).toBe('Inactiv');
    expect(formatValue('is_registered_member', true)).toBe('Da');
    expect(formatValue('birth_date', '1980-02-03')).toBe('03.02.1980');
    expect(formatValue('left_date', '2026-10-18T07:54:34.087')).toBe('18.10.2026');
    expect(formatValue('phone_number', '')).toBeNull();
    expect(formatValue('notes', null)).toBeNull();
  });

  it('describes a family link with names, including a spouse who is not a member', () => {
    expect(describeLink(link('child', 1, 2), names)).toBe('Familia Pop: Pop Ana — copil: Pop Dan');
    expect(describeLink({ ...link('spouse', 3, null), non_member_spouse_name: 'Maria', non_member_spouse_is_alive: false }, names))
      .toBe('Familia Pop: Pop Ion — soț/soție: Maria (nu e membru, decedat/ă)');
    expect(describeLink(null, names)).toBeNull();
  });

  it('tells apart two members with the same name when a link moves between them', () => {
    const sameName: NameLookup = { ...names, members: new Map([...names.members, [4, 'Pop Dan']]) };
    const [entry] = toHistoryEntries([row({
      entity_type: 'family', entity_id: 7, action: 'link_changed',
      changes: { link: { from: link('parent', 4, 1), to: link('parent', 2, 1) } },
    })], 'family', sameName);

    expect([entry.changes[0].from, entry.changes[0].to]).toEqual([
      'Familia Pop: Pop Dan (#4) — părinte: Pop Ana (#1)',
      'Familia Pop: Pop Dan (#2) — părinte: Pop Ana (#1)',
    ]);
  });
});

describe('history entries', () => {
  it('shows every changed field with its value before and after, in form order', () => {
    const [entry] = toHistoryEntries([row({
      changes: {
        phone_number: { from: '0722', to: '0733' },
        last_name: { from: 'Pop', to: 'Popa' },
        marital_status: { from: 'S', to: 'M' },
        some_new_column: { from: null, to: 'x' },
      },
    })], 'member', names);

    expect(entry.text).toBe('Secretar a modificat fișa');
    expect(entry.changes.map(c => [c.label, c.from, c.to])).toEqual([
      ['Nume', 'Pop', 'Popa'],
      ['Stare civilă', 'Necăsătorit/ă', 'Căsătorit/ă'],
      ['Telefon', '0722', '0733'],
      ['some_new_column', null, 'x'],
    ]);
  });

  it('groups one transaction into one entry: a new child and its family links', () => {
    const entries = toHistoryEntries([
      row({ id: 12, entity_type: 'family', entity_id: 7, action: 'link_added', source: 'family', changes: { link: { from: null, to: link('parent', 2, 1) } } }),
      row({ id: 11, action: 'created', source: 'family', changes: { first_name: { from: null, to: 'Dan' } } }),
      row({ id: 5, tx_id: 90, changes: { notes: { from: null, to: 'x' } } }),
    ], 'member', names);

    expect(entries).toHaveLength(2);
    expect(entries[0].id).toBe(11);
    expect(entries[0].text).toBe('Secretar a adăugat fișa din pagina familiei');
    expect(entries[0].changes.map(c => [c.label, c.from, c.to])).toEqual([
      ['Prenume', null, 'Dan'],
      ['Legătură de familie', null, 'Familia Pop: Pop Dan — părinte: Pop Ana'],
    ]);
  });

  it('words family changes and shows the head of household by name', () => {
    const [entry] = toHistoryEntries([row({
      entity_type: 'family', entity_id: 7,
      changes: { head_of_household_id: { from: 1, to: 3 }, marriage_date: { from: null, to: '2005-06-01' } },
    })], 'family', names);

    expect(entry.text).toBe('Secretar a modificat familia Pop');
    expect(entry.changes.map(c => [c.label, c.from, c.to])).toEqual([
      ['Cap de familie', 'Pop Ana', 'Pop Ion'],
      ['Data căsătoriei', null, '01.06.2005'],
    ]);
  });

  it('hides the delete flag on a deletion and names an unknown actor', () => {
    const [entry] = toHistoryEntries([row({
      action: 'deleted', actor_name: null, changes: { deleted: { from: false, to: true } },
    })], 'member', names);

    expect(entry.text).toBe('Autor necunoscut a șters fișa');
    expect(entry.changes).toEqual([]);
  });

  it('words a link handed to another member as a family change on the first member', () => {
    const [entry] = toHistoryEntries([row({
      entity_type: 'member', entity_id: 2, action: 'link_changed', source: 'diagnostics',
      changes: { link: { from: link('parent', 2, 1), to: link('parent', 3, 1) } },
    })], 'member', names);

    expect(entry.text).toBe('Secretar a schimbat legăturile de familie din diagnosticarea datelor');
    expect(entry.changes.map(c => [c.from, c.to])).toEqual([
      ['Familia Pop: Pop Dan — părinte: Pop Ana', 'Familia Pop: Pop Ion — părinte: Pop Ana'],
    ]);
  });

  it('collects the ids an entry refers to', () => {
    expect(referencedIds([
      row({ entity_type: 'family', entity_id: 7, changes: { head_of_household_id: { from: 1, to: 3 } } }),
      row({ entity_type: 'family', entity_id: 8, action: 'link_changed', changes: { link: { from: link('child', 1, 2), to: { ...link('child', 1, 2), family_id: 8 } } } }),
    ])).toEqual({ memberIds: [1, 3, 2], familyIds: [7, 8], categoryIds: [] });
  });
});

describe('history pages', () => {
  it('does not split a transaction across pages', () => {
    const rows = [row({ id: 4, tx_id: 3 }), row({ id: 3, tx_id: 2 }), row({ id: 2, tx_id: 2 }), row({ id: 1, tx_id: 1 })];

    expect(trimToWholeTransactions(rows, 2)).toEqual({ rows: [rows[0]], hasMore: true, nextBefore: 4 });
    expect(trimToWholeTransactions(rows, 4)).toEqual({ rows, hasMore: false, nextBefore: null });
  });

  it('neither skips nor repeats rows when two transactions interleave', () => {
    // B10, A9, B8 | A7 — A continues on the next page, so A9 must wait for it too
    const rows = [
      row({ id: 10, tx_id: 'B' as never }), row({ id: 9, tx_id: 'A' as never }),
      row({ id: 8, tx_id: 'B' as never }), row({ id: 7, tx_id: 'A' as never }),
    ];

    const first = trimToWholeTransactions(rows, 3);
    expect(first.rows.map(r => r.id)).toEqual([10]);
    expect(first.nextBefore).toBe(10);
  });

  it('counts a page in entries, keeping each transaction whole', () => {
    // Three entries: a transaction of 3 rows, then two of 1 row
    const rows = [
      row({ id: 9, tx_id: 3 }), row({ id: 8, tx_id: 3 }), row({ id: 7, tx_id: 3 }),
      row({ id: 6, tx_id: 2 }), row({ id: 5, tx_id: 1 }),
    ];

    const page = takeEntries(rows, 60, 2);
    expect(page.rows.map(r => r.id)).toEqual([9, 8, 7, 6]);
    expect(page.nextBefore).toBe(6);
    expect(page.hasMore).toBe(true);
    expect(takeEntries(rows, 60, 3)).toEqual({ rows, hasMore: false, nextBefore: null });
  });

  it('splits a transaction only when it is larger than a page', () => {
    const rows = [row({ id: 3 }), row({ id: 2 }), row({ id: 1 })];

    expect(trimToWholeTransactions(rows, 2)).toEqual({ rows: rows.slice(0, 2), hasMore: true, nextBefore: 2 });
  });
});

describe('song history', () => {
  const song = '{title: Har}\n[G]Ce har minunat\n[C]M-a mântuit\n[D]Pe mine';

  it('shows only the lines that changed, each block with where it sits', () => {
    const edited = '{title: Har}\n[G]Ce har minunat\n[C]Pe mine m-a salvat\n[D]Pe mine\n[G]Amin';

    expect(textChanges('k', 'Versuri și acorduri', song, edited).map(c => [c.label, c.from, c.to])).toEqual([
      ['Versuri și acorduri, rândul 3', '[C]M-a mântuit', '[C]Pe mine m-a salvat'],
      ['Versuri și acorduri, rândul 5', null, '[G]Amin'],
    ]);
  });

  it('places lines that were only removed in the old text', () => {
    const shorter = '{title: Har}\n[G]Ce har minunat';

    expect(textChanges('k', 'Versuri și acorduri', song, shorter).map(c => [c.label, c.from, c.to])).toEqual([
      ['Versuri și acorduri, rândurile 3–4, șterse', '[C]M-a mântuit\n[D]Pe mine', null],
    ]);
  });

  it('treats an empty text as no text', () => {
    expect(textChanges('k', 'Versuri și acorduri', '', 'a\nb')).toEqual([
      { field: 'k', label: 'Versuri și acorduri', from: null, to: '2 rânduri' },
    ]);
  });

  it('sums up a text that was only added or removed', () => {
    expect(textChanges('k', 'Versuri și acorduri', null, song)).toEqual([
      { field: 'k', label: 'Versuri și acorduri', from: null, to: '4 rânduri' },
    ]);
  });

  it('words song changes, names the category and marks the assistant', () => {
    const [entry] = toHistoryEntries([row({
      entity_type: 'song', entity_id: 5, source: 'ai_assistant',
      changes: { category_id: { from: 1, to: 2 }, original_key: { from: 'G', to: 'A' } },
    })], 'song', { ...names, songCategories: new Map([[1, 'Laudă'], [2, 'Închinare']]) });

    expect(entry.text).toBe('Secretar a modificat cântarea prin asistentul AI');
    expect(entry.changes.map(c => [c.label, c.from, c.to])).toEqual([
      ['Tonalitate', 'G', 'A'],
      ['Categorie', 'Laudă', 'Închinare'],
    ]);
  });
});

describe('member tags in the history', () => {
  const tagRow = (id: number, action: string, from: string | null, to: string | null) =>
    row({ id, action, changes: { tag: { from, to } } });

  it('words a tag put on the member', () => {
    const [entry] = toHistoryEntries([tagRow(1, 'tag_added', null, 'Vizită')], 'member', names);
    expect(entry.text).toBe('Secretar a pus eticheta „Vizită”');
    expect(entry.changes).toEqual([{ field: 'tag-1', label: 'Etichetă', from: null, to: 'Vizită' }]);
  });

  it('words a tag taken off the member', () => {
    const [entry] = toHistoryEntries([tagRow(1, 'tag_removed', 'Vizită', null)], 'member', names);
    expect(entry.text).toBe('Secretar a scos eticheta „Vizită”');
  });

  it('words several tag changes made at once', () => {
    const [entry] = toHistoryEntries(
      [tagRow(2, 'tag_added', null, 'B'), tagRow(1, 'tag_removed', 'A', null)], 'member', names);
    expect(entry.text).toBe('Secretar a schimbat etichetele');
    expect(entry.changes.map(c => [c.from, c.to])).toEqual([['A', null], [null, 'B']]);
  });

  it('words a tag whose name is gone, deleted outside the app', () => {
    const [entry] = toHistoryEntries([tagRow(1, 'tag_removed', null, null)], 'member', names);
    expect(entry.text).toBe('Secretar a scos o etichetă ștearsă');
    expect(entry.changes).toEqual([{ field: 'tag-1', label: 'Etichetă', from: 'etichetă ștearsă', to: null }]);
  });

  it('names both the family links and the tags when a merge moves them together', () => {
    const [entry] = toHistoryEntries([
      row({ id: 2, action: 'link_added', source: 'diagnostics', changes: { link: { from: null, to: link('parent', 2, 1) } } }),
      row({ id: 1, action: 'tag_added', source: 'diagnostics', changes: { tag: { from: null, to: 'Vizită' } } }),
    ], 'member', names);
    expect(entry.text).toMatch(/^Secretar a schimbat legăturile de familie și etichetele/);
  });
});

describe('data update requests in the history', () => {
  const requestRow = (id: number, channel: string) =>
    row({ id, action: 'update_request_sent', changes: { channel: { from: null, to: channel } } });

  it('words one sending on several channels, together with the tag it put on', () => {
    const [entry] = toHistoryEntries([
      row({ id: 3, action: 'tag_added', changes: { tag: { from: null, to: 'Necesită actualizare' } } }),
      requestRow(2, 'email'),
      requestRow(1, 'sms'),
    ], 'member', names);
    expect(entry.text).toBe('Secretar a trimis cererea de actualizare a datelor pe SMS și email');
    expect(entry.changes).toEqual([
      { field: 'request-1', label: 'Cerere de actualizare', from: null, to: 'SMS' },
      { field: 'request-2', label: 'Cerere de actualizare', from: null, to: 'Email' },
      { field: 'tag-3', label: 'Etichetă', from: null, to: 'Necesită actualizare' },
    ]);
  });

  it('words a request opened on WhatsApp', () => {
    const [entry] = toHistoryEntries([requestRow(1, 'whatsapp')], 'member', names);
    expect(entry.text).toBe('Secretar a trimis cererea de actualizare a datelor pe WhatsApp');
  });

  it('lists three channels with commas', () => {
    const [entry] = toHistoryEntries([requestRow(3, 'whatsapp'), requestRow(2, 'email'), requestRow(1, 'sms')], 'member', names);
    expect(entry.text).toBe('Secretar a trimis cererea de actualizare a datelor pe SMS, email și WhatsApp');
  });
});
