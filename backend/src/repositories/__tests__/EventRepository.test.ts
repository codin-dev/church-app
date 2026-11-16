import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';

// The repository under test talks to the throwaway database through this pool
const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { EventRepository } from '../EventRepository';
import type { Event } from '../../types';

const pg = new ThrowawayPostgres();
// No user is needed: created_by / updated_by accept NULL
const NO_USER = null as unknown as number;
// The request body carries dates as strings, as the event form sends them
const form = (data: Record<string, unknown>) => data as Partial<Event>;

describe.skipIf(!binDir)('EventRepository', () => {
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());

  it('updates a baptism when the form sends empty strings for the other types\' fields', async () => {
    const { pool } = await pg.freshDb();
    holder.pool = pool;
    const repo = new EventRepository();
    const created = await repo.create(
      form({ event_type: 'baptism', event_date: '2026-05-10', baptism_names: 'Ion Exemplu', baptism_count: 1 }),
      NO_USER,
    );

    const updated = await repo.update(created.id, form({
      event_type: 'baptism',
      event_date: '2026-05-11',
      baptism_names: 'Ion Exemplu, Ana Exemplu',
      baptism_count: 2,
      blessing_parents_names: '',
      blessing_child_name: '',
      blessing_child_birthdate: '',
      wedding_bride_name: '',
    }), NO_USER);

    expect(updated.baptism_count).toBe(2);
    expect(updated.baptism_names).toBe('Ion Exemplu, Ana Exemplu');
    expect(updated.blessing_child_birthdate).toBeNull();
  });

  it('still clears a text field sent as an empty string', async () => {
    const { pool } = await pg.freshDb();
    holder.pool = pool;
    const repo = new EventRepository();
    const created = await repo.create(
      form({ event_type: 'funeral', event_date: '2026-03-02', funeral_deceased_name: 'Ion', description: 'Notă' }),
      NO_USER,
    );
    const updated = await repo.update(created.id, form({ description: '', blessing_child_birthdate: '' }), NO_USER);
    expect(updated.description).toBe('');
  });

  it('creates an event when an unused date field is an empty string', async () => {
    const { pool } = await pg.freshDb();
    holder.pool = pool;
    const repo = new EventRepository();
    const created = await repo.create(
      form({ event_type: 'wedding', event_date: '2026-06-01', wedding_bride_name: 'Ana', wedding_groom_name: 'Ion',
        blessing_child_birthdate: '' }),
      NO_USER,
    );
    expect(created.blessing_child_birthdate).toBeNull();
  });
});
