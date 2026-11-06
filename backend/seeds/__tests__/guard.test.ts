import { describe, it, expect } from 'vitest';
import { assertResetAllowed, inspectDatabase, type Queryable } from '../guard';

const okEnv = { NODE_ENV: 'development', ALLOW_DB_RESET: 'local' } as NodeJS.ProcessEnv;

describe('assertResetAllowed', () => {
  it('refuză când NODE_ENV nu este development', () => {
    expect(() =>
      assertResetAllowed(
        { ...okEnv, NODE_ENV: 'production' },
        { hasMarker: true, hasUserData: true }
      )
    ).toThrow('NODE_ENV trebuie să fie development.');
  });

  it('refuză când NODE_ENV lipsește', () => {
    expect(() =>
      assertResetAllowed(
        { ALLOW_DB_RESET: 'local' } as NodeJS.ProcessEnv,
        { hasMarker: true, hasUserData: true }
      )
    ).toThrow('NODE_ENV trebuie să fie development.');
  });

  it('refuză când ALLOW_DB_RESET nu este local', () => {
    expect(() =>
      assertResetAllowed(
        { NODE_ENV: 'development' } as NodeJS.ProcessEnv,
        { hasMarker: true, hasUserData: true }
      )
    ).toThrow('Lipsește ALLOW_DB_RESET=local.');
    expect(() =>
      assertResetAllowed(
        { ...okEnv, ALLOW_DB_RESET: 'true' },
        { hasMarker: true, hasUserData: false }
      )
    ).toThrow('Lipsește ALLOW_DB_RESET=local.');
  });

  it('refuză o bază cu date și fără marker', () => {
    expect(() =>
      assertResetAllowed(okEnv, { hasMarker: false, hasUserData: true })
    ).toThrow(
      'Baza are date și nu a fost creată de seed (lipsește local_dev_marker). Refuz să o șterg.'
    );
  });

  it('permite când toate cele trei condiții sunt îndeplinite', () => {
    expect(() =>
      assertResetAllowed(okEnv, { hasMarker: true, hasUserData: true })
    ).not.toThrow();
  });

  it('permite o bază fără date și fără marker', () => {
    expect(() =>
      assertResetAllowed(okEnv, { hasMarker: false, hasUserData: false })
    ).not.toThrow();
  });
});

describe('inspectDatabase', () => {
  /** Fake Queryable: `tables` maps an existing table to whether it has rows; the rest is missing. */
  const fakeDb = (tables: Record<string, boolean>, marker: boolean): Queryable & { sql: string[] } => {
    const sql: string[] = [];
    return {
      sql,
      async query(text: string) {
        sql.push(text);
        const regclass = /to_regclass\('public\.(\w+)'\)/.exec(text);
        if (regclass) {
          const name = regclass[1];
          return { rows: [{ present: name === 'local_dev_marker' ? marker : name in tables }] };
        }
        const from = /FROM public\.(\w+)/.exec(text);
        if (from && from[1] in tables) return { rows: [{ has_rows: tables[from[1]] }] };
        throw new Error(`relation does not exist: ${text}`);
      },
    };
  };

  it('reports user data when users has rows and there is no marker', async () => {
    const db = fakeDb({ users: true, members: false }, false);
    expect(await inspectDatabase(db)).toEqual({ hasMarker: false, hasUserData: true });
    expect(db.sql.some(s => s.includes('FROM public.users'))).toBe(true);
  });

  it('skips a missing table instead of querying it', async () => {
    const db = fakeDb({ members: false }, true);
    expect(await inspectDatabase(db)).toEqual({ hasMarker: true, hasUserData: false });
    expect(db.sql.some(s => /FROM (public\.)?users\b/.test(s))).toBe(false);
  });
});
