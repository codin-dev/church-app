import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withSandbox } from './restore-kit.mjs';

const RUNNING = 'STATE=running\nFROM=1.1.0\nTO=1.2.0\nBACKUP=chapp-preupdate-20260101T000000Z-abc.tar.gz\n';
const stateFile = box => join(box.deploy, '.update-state');
const afterRestore = box => join(box.deploy, '.update-state.after-restore');

test('a successful restore during an unfinished update sets the update record aside and says rollback is gone', () => withSandbox(async box => {
  writeFileSync(stateFile(box), RUNNING);
  const result = await box.run([box.makeArchive(), '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.equal(existsSync(stateFile(box)), false);
  assert.equal(readFileSync(afterRestore(box), 'utf8'), RUNNING);
  assert.match(result.out, /\.update-state a fost redenumit \.update-state\.after-restore/);
  assert.match(result.out, /manage\.sh rollback nu mai este oferit/);
  // the rollback would put the pre-update copy over the data just restored: it now refuses
  const rollback = await box.run(['--yes'], { command: 'rollback' });
  assert.notEqual(rollback.status, 0, rollback.out);
  assert.match(rollback.out, /Nu există nicio actualizare de anulat/);
}));

test('a restore that changes nothing keeps the update record where it is', () => withSandbox(async box => {
  writeFileSync(stateFile(box), RUNNING);
  const result = await box.run([box.makeArchive({ raw: 'not a gzip archive', name: 'corrupt.tar.gz' }), '--yes']);
  assert.equal(result.status, 1, result.out);
  assert.equal(readFileSync(stateFile(box), 'utf8'), RUNNING);
  assert.equal(existsSync(afterRestore(box)), false);
}));

test('a finished update record is left alone by a restore', () => withSandbox(async box => {
  const done = RUNNING.replace('running', 'done');
  writeFileSync(stateFile(box), done);
  const result = await box.run([box.makeArchive(), '--yes']);
  assert.equal(result.status, 0, result.out);
  assert.equal(readFileSync(stateFile(box), 'utf8'), done);
  assert.equal(existsSync(afterRestore(box)), false);
}));
