import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_ONLY_PERMISSIONS,
  BASE_PERMISSIONS,
  ZONES,
  applyZoneSelection,
  cumulativePermissions,
  effectiveAccess,
  roleSummary,
  zoneStateFor,
} from '../zones';

const zone = (key: string) => {
  const found = ZONES.find(z => z.key === key);
  if (!found) throw new Error(`zone ${key} missing`);
  return found;
};

describe('zoneStateFor', () => {
  it('reports edit for songs with view and manage', () => {
    expect(zoneStateFor(zone('songs'), new Set(['view_songs', 'manage_songs'])))
      .toEqual({ zoneKey: 'songs', level: 'edit', canApprove: false, custom: false });
  });

  it('marks a gap below the granted permission as custom', () => {
    expect(zoneStateFor(zone('songs'), new Set(['manage_song_categories'])))
      .toMatchObject({ level: 'none', custom: true });
  });

  it('reports full for members with every member permission', () => {
    const perms = new Set(['view_members', 'edit_members', 'manage_members', 'delete_members']);
    expect(zoneStateFor(zone('members'), perms).level).toBe('full');
  });

  it('keeps approval separate from the level', () => {
    expect(zoneStateFor(zone('meeting_minutes'), new Set(['view_meeting_minutes', 'approve_meeting_minutes'])))
      .toEqual({ zoneKey: 'meeting_minutes', level: 'view', canApprove: true, custom: false });
  });
});

describe('cumulativePermissions', () => {
  it('adds lower levels to the chosen one', () => {
    expect(cumulativePermissions(zone('songs'), 'full').sort())
      .toEqual(['manage_song_categories', 'manage_songs', 'view_songs']);
    expect(cumulativePermissions(zone('songs'), 'none')).toEqual([]);
  });
});

describe('document registry zone', () => {
  it('keeps cancelling apart from the levels, as the extra toggle', () => {
    const registry = zone('document_registry');
    expect(cumulativePermissions(registry, 'full')).not.toContain('cancel_registry_numbers');
    const pastor = zoneStateFor(registry, new Set(['view_document_registry', 'take_registry_numbers']));
    expect(pastor).toMatchObject({ level: 'edit', canApprove: false, custom: false });
    expect(applyZoneSelection([], registry, 'edit', true))
      .toEqual(['view_document_registry', 'take_registry_numbers', 'cancel_registry_numbers']);
  });
});

describe('letters zone', () => {
  it('maps letters permissions to view/edit/full', () => {
    expect(cumulativePermissions(zone('letters'), 'full'))
      .toEqual(['view_letters', 'issue_letters', 'manage_letter_templates']);
  });
});

describe('applyZoneSelection', () => {
  it('sets the zone to the chosen level and keeps other permissions', () => {
    expect(applyZoneSelection(['view_songs', 'send_bulk_messages'], zone('songs'), 'full', false).sort())
      .toEqual(['manage_song_categories', 'manage_songs', 'send_bulk_messages', 'view_songs']);
  });

  it('removes every zone permission on none', () => {
    const result = applyZoneSelection(['view_songs', 'manage_songs', 'view_events'], zone('songs'), 'none', false);
    expect(result).toEqual(['view_events']);
  });

  it('adds and removes the approval permission', () => {
    expect(applyZoneSelection([], zone('certificates'), 'edit', true).sort())
      .toEqual(['approve_certificates', 'issue_certificates']);
    expect(applyZoneSelection(['approve_certificates', 'issue_certificates'], zone('certificates'), 'edit', false))
      .toEqual(['issue_certificates']);
  });
});

describe('effectiveAccess', () => {
  it('combines roles and lists every contributing role as a source', () => {
    const media = { id: 5, key: 'media', displayName: 'Media' };
    const singer = { id: 6, key: 'cantaret_view', displayName: 'Cântăreț – vizualizare' };
    const result = effectiveAccess([
      { ref: media, permissions: ['view_songs', 'manage_songs'] },
      { ref: singer, permissions: ['view_songs'] },
    ]);
    expect(result).toEqual([
      { zoneKey: 'songs', label: 'Cântări și program serviciu', level: 'edit', canApprove: false, sources: [media, singer] },
    ]);
  });
  it('gives the senior pastor only the registry cancel toggle, with its own label', () => {
    const senior = { id: 9, key: 'senior_pastor', displayName: 'Pastor principal' };
    expect(effectiveAccess([{ ref: senior, permissions: ['cancel_registry_numbers'] }])).toEqual([
      {
        zoneKey: 'document_registry', label: 'Registru de intrare-ieșire', level: 'none', canApprove: true,
        approveLabel: 'poate anula numere', sources: [senior],
      },
    ]);
  });
});

describe('roleSummary', () => {
  it('lists the first zones with access', () => {
    expect(roleSummary(['view_songs', 'view_events'])).toBe('Cântări și program serviciu, Evenimente');
  });
});

describe('permission coverage', () => {
  it('maps every permission created by a migration', () => {
    const dir = path.resolve(__dirname, '../../../migrations');
    const pattern = /\(\s*'([a-z_]+)'\s*,/g;
    const names = new Set<string>();
    for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      const sql = readFileSync(path.join(dir, file), 'utf8');
      for (const insert of sql.match(/INSERT INTO permissions[\s\S]*?;/gi) ?? []) {
        for (const match of insert.matchAll(pattern)) names.add(match[1]);
      }
      for (const [, next, previous] of sql.matchAll(/UPDATE permissions SET name = '([a-z_]+)'[^;]*WHERE name = '([a-z_]+)'/gi)) {
        names.delete(previous);
        names.add(next);
      }
    }
    const mapped = new Set<string>([...ADMIN_ONLY_PERMISSIONS, ...BASE_PERMISSIONS]);
    for (const z of ZONES) {
      Object.values(z.levels).forEach(list => list?.forEach(p => mapped.add(p)));
      if (z.approve) mapped.add(z.approve);
    }
    expect(names.size).toBeGreaterThan(40);
    expect([...names].filter(n => !mapped.has(n))).toEqual([]);
  });
});
