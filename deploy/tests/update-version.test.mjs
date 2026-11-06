import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withSandbox } from './restore-kit.mjs';

const REGISTRY = 'registry.test/acme';
const registryMode = (box, releaseVersion) => {
  writeFileSync(box.envPath, `${box.envText()}REGISTRY=${REGISTRY}\n`);
  writeFileSync(join(box.deploy, 'release.env'), `REGISTRY=${REGISTRY}\nAPP_VERSION=${releaseVersion}\n`);
};
const update = (box, args = []) => box.run(args, { command: 'update', extra: { UPDATE_DISK_KB: '99999999' } });

test('update <version> warns in Romanian when release.env is of another version', () => withSandbox(async box => {
  registryMode(box, '1.3.0');
  const result = await update(box, ['1.4.0']);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /Atenție: release\.env din .* este al versiunii 1\.3\.0, nu al versiunii cerute 1\.4\.0/);
  assert.match(result.out, /fișierele Compose din acest folder nu sunt ale versiunii 1\.4\.0/);
  assert.match(result.out, /eticheta versiunii 1\.4\.0/);
  // The checkout lives in the parent of deploy/, which is where the tag is fetched
  const folder = /de la furnizor în (\S+), apoi rulați: manage\.sh update/.exec(result.out)?.[1];
  assert.ok([box.root, realpathSync(box.root)].includes(folder), `${folder} is not ${box.root}`);
  // After an exit 0 a second update does nothing: the warning says how the new Compose files are applied
  assert.match(result.out, /Dacă această actualizare se termină cu ieșire 0, .*nu mai rulați manage\.sh update .*docker compose -p church-app up -d \(în \S+\/deploy\)/);
}));

test('no warning when release.env matches the version asked for', () => withSandbox(async box => {
  registryMode(box, '1.3.0');
  const same = await update(box, ['1.3.0']);
  assert.equal(same.status, 0, same.out);
  assert.doesNotMatch(same.out, /nu al versiunii cerute/);
}));

test('no warning without release.env', () => withSandbox(async box => {
  writeFileSync(box.envPath, `${box.envText()}REGISTRY=${REGISTRY}\n`);
  const none = await update(box, ['1.3.0']);
  assert.equal(none.status, 0, none.out);
  assert.doesNotMatch(none.out, /nu al versiunii cerute/);
}));

test('the placeholder release.env of a source checkout gives no warning', () => withSandbox(async box => {
  writeFileSync(box.envPath, `${box.envText()}REGISTRY=${REGISTRY}\n`);
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=<registry>\nAPP_VERSION=<version>\n');
  const result = await update(box, ['1.3.0']);
  assert.equal(result.status, 0, result.out);
  assert.doesNotMatch(result.out, /nu al versiunii cerute/);
}));
