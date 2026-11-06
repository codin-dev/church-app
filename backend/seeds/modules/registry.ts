import type { PoolClient } from 'pg';
import type { SeedModule } from '../context';
import { ACCOUNT_INDEX } from '../accounts';

interface EntryPlan {
  direction: 'in' | 'out';
  category: 'registration_request' | 'baptism_request' | 'certificate_request' | 'manual';
  subject: string;
  counterparty?: string;
  /** Index among the seeded requests of this category, for a request-backed row. */
  source?: number;
  /** Position (0-based) of the earlier entry this one answers. */
  answers?: number;
  cancelled?: string;
}

const CURRENT: EntryPlan[] = [
  { direction: 'in', category: 'registration_request', subject: 'Cerere de înscriere', source: 0 },
  { direction: 'in', category: 'manual', subject: 'Invitație la conferința pastorală', counterparty: 'Comunitatea Bisericilor Penticostale' },
  { direction: 'out', category: 'manual', subject: 'Răspuns la invitația pentru conferință', counterparty: 'Comunitatea Bisericilor Penticostale', answers: 1 },
  { direction: 'in', category: 'baptism_request', subject: 'Cerere de botez', source: 0 },
  { direction: 'in', category: 'certificate_request', subject: 'Cerere de adeverință', source: 0 },
  { direction: 'out', category: 'manual', subject: 'Adresă către primărie pentru autorizația de construire', counterparty: 'Primăria Satu Nou' },
  { direction: 'in', category: 'manual', subject: 'Notificare privind taxele locale', counterparty: 'Primăria Satu Nou' },
  { direction: 'out', category: 'manual', subject: 'Scrisoare de recomandare', counterparty: 'Biserica din Valea Albă' },
  { direction: 'in', category: 'registration_request', subject: 'Cerere de înscriere', source: 1 },
  { direction: 'out', category: 'manual', subject: 'Număr cerut din greșeală', cancelled: 'Document înregistrat de două ori' },
  { direction: 'in', category: 'manual', subject: 'Cerere de sprijin pentru familii', counterparty: 'Asociația Mâna Întinsă' },
  { direction: 'out', category: 'manual', subject: 'Răspuns la cererea de sprijin', counterparty: 'Asociația Mâna Întinsă', answers: 10 },
  { direction: 'in', category: 'baptism_request', subject: 'Cerere de botez', source: 1 },
  { direction: 'out', category: 'manual', subject: 'Raport anual către comunitate', counterparty: 'Comunitatea Bisericilor Penticostale' },
  { direction: 'in', category: 'manual', subject: 'Factură utilități', counterparty: 'Furnizor energie' },
];

const PREVIOUS: EntryPlan[] = [
  { direction: 'in', category: 'manual', subject: 'Invitație la întâlnirea tinerilor', counterparty: 'Comunitatea Bisericilor Penticostale' },
  { direction: 'out', category: 'manual', subject: 'Confirmare de participare', counterparty: 'Comunitatea Bisericilor Penticostale', answers: 0 },
  { direction: 'out', category: 'manual', subject: 'Adresă către școală pentru sala de clasă', counterparty: 'Școala Gimnazială Satu Nou' },
  { direction: 'in', category: 'manual', subject: 'Aprobare folosire sală', counterparty: 'Școala Gimnazială Satu Nou', answers: 2 },
  { direction: 'in', category: 'manual', subject: 'Notificare ISU privind verificarea instalațiilor', counterparty: 'ISU' },
  { direction: 'out', category: 'manual', subject: 'Răspuns către ISU', counterparty: 'ISU', answers: 4 },
  { direction: 'out', category: 'manual', subject: 'Scrisoare de mulțumire pentru donație', counterparty: 'Donator local' },
  { direction: 'in', category: 'manual', subject: 'Cerere de colaborare', counterparty: 'Asociația Mâna Întinsă' },
  { direction: 'out', category: 'manual', subject: 'Număr anulat', cancelled: 'Adresat greșit' },
  { direction: 'out', category: 'manual', subject: 'Raport anual către comunitate', counterparty: 'Comunitatea Bisericilor Penticostale' },
];

const SOURCE_TABLES = {
  registration_request: 'registration_requests',
  baptism_request: 'baptism_requests',
  certificate_request: 'certificate_requests',
} as const;

async function sourceIds(client: PoolClient): Promise<Record<string, number[]>> {
  const out: Record<string, number[]> = {};
  for (const [category, table] of Object.entries(SOURCE_TABLES)) {
    const { rows } = await client.query(`SELECT id FROM ${table} ORDER BY id LIMIT 3`);
    out[category] = rows.map(r => r.id);
  }
  return out;
}

/** Inserts the plan as a gapless series starting at `startNumber`; returns the next free number. */
async function insertSeries(
  client: PoolClient, year: number, startNumber: number, plans: EntryPlan[],
  sources: Record<string, number[]>, userId: number
): Promise<number> {
  const entryIds: number[] = [];
  for (const [i, plan] of plans.entries()) {
    const sourceId = plan.source !== undefined ? sources[plan.category][plan.source] : undefined;
    const hasSource = sourceId !== undefined;
    const { rows } = await client.query(
      // Dates never decrease with the number and stay inside the year (and never in the future).
      `INSERT INTO registry_entries
         (year, number, registered_on, direction, category, subject, counterparty, source_type, source_id,
          linked_entry_id, is_legacy_import, created_by, cancelled_at, cancelled_by, cancel_reason)
       VALUES ($1, $2,
         LEAST(make_date($1, 1, 1) + $3::int, (NOW() AT TIME ZONE 'Europe/Bucharest')::date, make_date($1, 12, 31)),
         $4, $5, $6, $7, $8, $9, $10, $11, $12,
         CASE WHEN $13::text IS NULL THEN NULL ELSE NOW() END,
         CASE WHEN $13::text IS NULL THEN NULL ELSE $12::int END, $13)
       RETURNING id`,
      [year, startNumber + i, i * (year % 2 === 0 ? 17 : 23), plan.direction, plan.category, plan.subject,
        plan.counterparty ?? null, hasSource ? plan.category : null, hasSource ? sourceId : null,
        plan.answers !== undefined ? entryIds[plan.answers] : null, false, userId,
        plan.cancelled ?? null]
    );
    entryIds.push(rows[0].id);
  }
  return startNumber + plans.length;
}

/** The incoming/outgoing registry: the current year (with one cancelled number) and the previous, closed year. */
export const registryModule: SeedModule = {
  name: 'registry',
  async run({ client, ids, log }) {
    const adminUser = ids.users[ACCOUNT_INDEX.admin];
    const sources = await sourceIds(client);
    const { rows } = await client.query(
      `SELECT EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Europe/Bucharest'))::int AS year`
    );
    const year: number = rows[0].year;

    // The previous year goes first: the current year row already exists from the migration.
    await client.query(
      `INSERT INTO registry_years (year, next_number, start_number, start_confirmed_at, start_confirmed_by,
         closed_at, closed_by, closing_note)
       VALUES ($1, $2, 1, NOW(), $3, NOW(), $3, $4)`,
      [year - 1, PREVIOUS.length + 1, adminUser, 'Anul a fost închis după verificarea registrului împreună cu pastorul.']
    );
    await insertSeries(client, year - 1, 1, PREVIOUS, {}, adminUser);

    const { rows: current } = await client.query('SELECT start_number FROM registry_years WHERE year = $1', [year]);
    const start: number = current[0].start_number;
    const next = await insertSeries(client, year, start, CURRENT, sources, adminUser);
    await client.query('UPDATE registry_years SET next_number = $2 WHERE year = $1', [year, next]);

    log(`registry: ${PREVIOUS.length} intrări în ${year - 1} (an închis), ${CURRENT.length} în ${year}`);
  },
};
