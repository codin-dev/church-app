import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { describe, expect, it } from 'vitest';

// The admin passes every check (spec: "Admin are mereu tot"), so a user's permissions are only
// ever tested through hasPermission — never by reading user.permissions directly.
const ROOTS = [join(__dirname, '../..'), join(__dirname, '../../../../frontend/src')];
const ALLOWED = new Set(['access/checks.ts', 'contexts/AuthContext.tsx']);
const RAW_CHECK = /user[!?]?\.permissions[!?]?\.(includes|some|every|indexOf)\(/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === '__tests__') return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('permission checks', () => {
  it('always go through hasPermission so the admin is never refused', () => {
    const offenders = ROOTS.flatMap(root => sourceFiles(root)
      .filter(file => !ALLOWED.has(relative(root, file)))
      .flatMap(file => readFileSync(file, 'utf8').split('\n')
        .map((line, i) => (RAW_CHECK.test(line) ? `${relative(root, file)}:${i + 1}` : null))
        .filter((hit): hit is string => hit !== null)));
    expect(offenders).toEqual([]);
  });
});
