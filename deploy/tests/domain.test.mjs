import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { withSandbox } from './restore-kit.mjs';

const run = (box, args, opts = {}) => box.run(args, { command: 'domain', ...opts });
const restarted = box => /restart backend/.test(box.dockerLog());
const ranTool = box => /dist\/scripts\/domain\.js (set|clear)/.test(box.dockerLog());

test('set warns that passkeys made under the old address stop working and asks to confirm', () => withSandbox(async box => {
  for (const stdin of ['', 'nu\n', 'DA\n']) {
    const refused = await run(box, ['set', 'biserica.exemplu.ro'], { stdin });
    assert.equal(refused.status, 1, refused.out);
    assert.match(refused.out, /cheile de acces \(passkey\)/);
    assert.match(refused.out, /anulată/);
    assert.equal(ranTool(box), false);
  }
  const typed = await run(box, ['set', 'biserica.exemplu.ro'], { stdin: 'da\n' });
  assert.equal(typed.status, 0, typed.out);
  assert.match(box.dockerLog(), /exec -T backend node dist\/scripts\/domain\.js set biserica\.exemplu\.ro/);
  const forced = await run(box, ['set', 'altul.exemplu.ro', '--yes']);
  assert.equal(forced.status, 0, forced.out);
  assert.doesNotMatch(forced.out, /passkey/);
}));

test('the backend restarts after a change so the address takes effect', () => withSandbox(async box => {
  const ok = await run(box, ['set', 'biserica.exemplu.ro', '--yes']);
  assert.equal(ok.status, 0, ok.out);
  const log = box.dockerLog();
  assert.ok(log.indexOf('domain.js set') !== -1 && log.indexOf('domain.js set') < log.indexOf('restart backend'), 'restart comes after the change');
  const cleared = await run(box, ['clear', '--yes']);
  assert.equal(cleared.status, 0, cleared.out);
  assert.ok(box.dockerLog().includes('domain.js clear'));
  assert.equal((box.dockerLog().match(/restart backend/g) ?? []).length, 2);
}));

test('a refused change leaves the backend running and says nothing changed', () => withSandbox(async box => {
  const failed = await run(box, ['set', 'biserica.exemplu.ro', '--yes'], { extra: { FAKE_DOMAIN_EXIT: '1', FAKE_DOMAIN_OUT: 'Asistentul de configurare nu este terminat încă.' } });
  assert.equal(failed.status, 1);
  assert.match(failed.out, /Asistentul de configurare/);
  assert.match(failed.out, /nu a fost schimbat/);
  assert.equal(restarted(box), false);
}));

test('show changes nothing and needs no confirmation', () => withSandbox(async box => {
  const shown = await run(box, ['show'], { extra: { FAKE_DOMAIN_OUT: 'Niciun domeniu salvat' } });
  assert.equal(shown.status, 0, shown.out);
  assert.match(shown.out, /Niciun domeniu/);
  assert.equal(restarted(box), false);
}));

test('wrong arguments print the usage and run nothing', () => withSandbox(async box => {
  for (const args of [[], ['set'], ['clear', 'x.exemplu.ro'], ['bogus'], ['set', '--bad']]) {
    const result = await run(box, args);
    assert.equal(result.status, 2, `${args.join(' ')}: ${result.out}`);
    assert.match(result.out, /Folosire/);
  }
  assert.equal(ranTool(box), false);
}));

test('manage.sh lists the domain command', () => withSandbox(async box => {
  const help = await box.run([], { command: 'help' });
  assert.match(help.out, /domain\s+Domeniul serverului/);
}));

test('the wizard refusal comes before the question, and nothing is locked or asked', () => withSandbox(async box => {
  const refused = await run(box, ['set', 'biserica.exemplu.ro'], { stdin: 'da\n', extra: { FAKE_DOMAIN_CHECK_EXIT: '1', FAKE_DOMAIN_CHECK_OUT: 'Asistentul de configurare nu este terminat încă.' } });
  assert.equal(refused.status, 1, refused.out);
  assert.match(refused.out, /Asistentul de configurare/);
  assert.doesNotMatch(refused.out, /Scrieți "da"|passkey/);
  assert.doesNotMatch(box.dockerLog(), /domain\.js set/);
  assert.equal(existsSync(join(box.deploy, '.lock')), false, 'the lock is taken only after the answer');
  const declined = await run(box, ['set', 'biserica.exemplu.ro'], { stdin: 'nu\n' });
  assert.equal(declined.status, 1);
  assert.equal(existsSync(join(box.deploy, '.lock')), false, 'a declined change never takes the lock');
  const accepted = await run(box, ['set', 'biserica.exemplu.ro'], { stdin: 'da\n' });
  assert.equal(accepted.status, 0, accepted.out);
  assert.equal(existsSync(join(box.deploy, '.lock')), true);
}));

test('a failed rollback has its own exit code and message, not "nothing changed"', () => withSandbox(async box => {
  const failed = await run(box, ['set', 'biserica.exemplu.ro', '--yes'], { extra: { FAKE_DOMAIN_EXIT: '3', FAKE_DOMAIN_OUT: 'Revenirea la configurarea anterioară nu a reușit.' } });
  assert.equal(failed.status, 3, failed.out);
  assert.match(failed.out, /manage\.sh domain set .*manage\.sh domain clear|domain clear/);
  assert.match(failed.out, /nu s-a putut anula|poate fi în stare nesigură|nu a reușit/);
  assert.doesNotMatch(failed.out, /rămas cum era|nu a fost schimbat/);
  assert.doesNotMatch(failed.out, /administrator/);
  assert.equal(restarted(box), false);
}));

test('a failed restart and a backend that does not come back each get a Romanian message', () => withSandbox(async box => {
  const noRestart = await run(box, ['set', 'biserica.exemplu.ro', '--yes'], { extra: { FAKE_RESTART_FAIL: '1' } });
  assert.equal(noRestart.status, 1);
  assert.match(noRestart.out, /Domeniul a fost schimbat, dar aplicația nu a putut fi repornită/);
  assert.match(noRestart.out, /manage\.sh domain restart/);
  assert.doesNotMatch(noRestart.out, /no such service/);
  const slow = await run(box, ['clear', '--yes'], { extra: { FAKE_HEALTH: 'unhealthy', DOMAIN_HEALTH_WAIT: '2' } });
  assert.equal(slow.status, 1);
  assert.match(slow.out, /Domeniul a fost schimbat, dar aplicația nu a repornit în timp/);
  assert.match(slow.out, /manage\.sh domain restart|domain show/);
}));

test('domain restart restarts the backend and waits for it', () => withSandbox(async box => {
  const ok = await run(box, ['restart']);
  assert.equal(ok.status, 0, ok.out);
  assert.ok(restarted(box));
  assert.doesNotMatch(box.dockerLog(), /domain\.js/);
  const bad = await run(box, ['restart'], { extra: { FAKE_RESTART_FAIL: '1' } });
  assert.equal(bad.status, 1);
  assert.doesNotMatch(bad.out, /no such service/);
}));

test('an interrupt says the change may still finish and what to run', () => withSandbox(async box => {
  const child = spawn(join(box.deploy, 'manage.sh'), ['domain', 'set', 'biserica.exemplu.ro', '--yes'], { env: { ...box.env, FAKE_DOMAIN_SLEEP: '3' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', c => { out += c; });
  child.stderr.on('data', c => { out += c; });
  await new Promise(r => setTimeout(r, 1000));
  child.kill('SIGINT');
  const status = await new Promise(resolve => child.on('close', resolve));
  assert.equal(status, 130, out);
  assert.match(out, /întreruptă|Întrerupt/);
  assert.match(out, /poate totuși să se termine/);
  assert.match(out, /manage\.sh domain show/);
  assert.match(out, /manage\.sh domain restart/);
}));

// ---- whole-branch review fixes ----
import { writeFileSync } from 'node:fs';

test('set, clear and show say in Romanian that the backend is stopped, and run nothing', () => withSandbox(async box => {
  writeFileSync(box.state('stopped-backend'), '');
  for (const args of [['set', 'biserica.exemplu.ro', '--yes'], ['clear', '--yes'], ['show']]) {
    const result = await run(box, args);
    assert.equal(result.status, 1, `${args.join(' ')}: ${result.out}`);
    assert.match(result.out, /nu rulează/);
    assert.doesNotMatch(result.out, /service .* is not running|not running/);
  }
  assert.doesNotMatch(box.dockerLog(), /domain\.js/);
}));

test('restart, set and clear refuse while an update has not finished', () => withSandbox(async box => {
  writeFileSync(join(box.deploy, '.update-state'), 'STATE=running\nFROM=1.2.0\nTO=1.3.0\nBACKUP=\n');
  for (const args of [['restart'], ['set', 'biserica.exemplu.ro', '--yes'], ['clear', '--yes']]) {
    const result = await run(box, args);
    assert.equal(result.status, 1, `${args.join(' ')}: ${result.out}`);
    assert.match(result.out, /manage\.sh rollback/);
  }
  assert.equal(restarted(box), false);
  assert.equal(ranTool(box), false);
}));
