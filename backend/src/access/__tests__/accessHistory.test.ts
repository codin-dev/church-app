import { describe, expect, it } from 'vitest';
import { AccessAuditRow, toAccessHistoryEntry } from '../accessHistory';

const row = (overrides: Partial<AccessAuditRow>): AccessAuditRow => ({
  id: 3,
  action: 'role_updated',
  details: {},
  actor_name: 'Pop Ion',
  target_name: null,
  created_at: new Date('2026-10-18T08:00:00Z'),
  ...overrides,
});

describe('role history', () => {
  it('shows a renamed role and its description before and after', () => {
    const entry = toAccessHistoryEntry(row({
      details: { roleName: 'Secretariat', before: { displayName: 'Secretar', description: null }, after: { displayName: 'Secretariat', description: 'Acte' } },
    }), 'role', {});

    expect(entry.text).toBe('Pop Ion a modificat rolul');
    expect(entry.changes.map(c => [c.label, c.from, c.to])).toEqual([
      ['Nume', 'Secretar', 'Secretariat'],
      ['Descriere', null, 'Acte'],
    ]);
  });

  it('reads each permission granted or taken away by its description', () => {
    const entry = toAccessHistoryEntry(row({
      action: 'role_permissions_changed',
      details: { roleName: 'Secretar', added: ['edit_members'], removed: ['delete_members'] },
    }), 'role', { edit_members: 'Modifică datele membrilor', delete_members: 'Șterge membri' });

    expect(entry.text).toBe('Pop Ion a schimbat permisiunile rolului');
    expect(entry.changes.map(c => [c.label, c.from, c.to])).toEqual([
      ['Modifică datele membrilor', 'Nu', 'Da'],
      ['Șterge membri', 'Da', 'Nu'],
    ]);
  });

  it('names who was given or lost the role, and an automatic grant', () => {
    expect(toAccessHistoryEntry(row({ action: 'role_assigned', target_name: 'Pop Ana' }), 'role', {}).text)
      .toBe('Pop Ion a dat rolul lui Pop Ana');
    expect(toAccessHistoryEntry(row({ action: 'role_revoked', target_name: 'Pop Ana' }), 'role', {}).text)
      .toBe('Pop Ion a scos rolul de la Pop Ana');
    expect(toAccessHistoryEntry(row({ action: 'role_assigned', actor_name: null, target_name: 'Pop Ana', details: { automatic: true } }), 'role', {}).text)
      .toBe('Sistemul a dat rolul lui Pop Ana, automat');
  });
});

describe('account history', () => {
  it('shows a role given or taken away from the account as held or not', () => {
    const given = toAccessHistoryEntry(row({ action: 'role_assigned', details: { roleName: 'Secretar' } }), 'user');
    const taken = toAccessHistoryEntry(row({ action: 'role_revoked', details: { roleName: 'Secretar' } }), 'user');

    expect(given.text).toBe('Pop Ion i-a dat rolul Secretar');
    expect(given.changes.map(c => [c.label, c.from, c.to])).toEqual([['Rolul Secretar', 'Nu', 'Da']]);
    expect(taken.changes.map(c => [c.label, c.from, c.to])).toEqual([['Rolul Secretar', 'Da', 'Nu']]);
  });

  it('shows a deactivation, including one that came with a member status change', () => {
    const entry = toAccessHistoryEntry(row({ action: 'user_deactivated', details: { memberStatus: 'transfer' } }), 'user');

    expect(entry.text).toBe('Pop Ion a dezactivat contul odată cu schimbarea statusului de membru');
    expect(entry.changes.map(c => [c.label, c.from, c.to])).toEqual([['Cont activ', 'Da', 'Nu']]);
  });

  it('shows on the role page whom an invitation gave the role to', () => {
    const entry = toAccessHistoryEntry(row({ action: 'user_invited', target_name: 'Pop Ana', details: { roleNames: ['Secretar'] } }), 'role');

    expect(entry.text).toBe('Pop Ion a dat rolul lui Pop Ana, la invitație');
    expect(entry.changes).toEqual([]);
  });

  it('lists the roles an invitation gave', () => {
    const entry = toAccessHistoryEntry(row({ action: 'user_invited', details: { roleNames: ['Membru', 'Secretar'] } }), 'user');

    expect(entry.changes.map(c => [c.label, c.from, c.to])).toEqual([['Roluri', null, 'Membru, Secretar']]);
  });
});
