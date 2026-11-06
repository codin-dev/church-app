import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withSandbox } from './restore-kit.mjs';

const cronDir = box => join(box.root, 'cron.d');
const backup = (box, args, project, extra = {}) => {
  mkdirSync(cronDir(box), { recursive: true });
  return box.run(args, { command: 'backup', extra: { BACKUP_CRON_DIR: cronDir(box), ...(project ? { CHURCH_PROJECT: project } : {}), ...extra } });
};
const entry = file => readFileSync(file, 'utf8').split('\n').find(line => /^\d/.test(line));

test('the cron line carries the project name, the default one included', () => withSandbox(async box => {
  assert.equal((await backup(box, ['schedule', '04:30'], undefined, { BACKUP_LOG_FILE: join(box.root, 'b.log') })).status, 0);
  assert.equal(entry(join(cronDir(box), 'church-app-backup')),
    `30 4 * * * root CHURCH_PROJECT=church-app ${box.deploy}/manage.sh backup run --cron >> ${join(box.root, 'b.log')} 2>&1`);
}));

test('two projects get two cron files and two logs, and neither overwrites the other', () => withSandbox(async box => {
  assert.equal((await backup(box, ['schedule', '02:00'], 'alpha')).status, 0);
  assert.equal((await backup(box, ['schedule', '03:15'], 'beta')).status, 0);
  assert.deepEqual(readdirSync(cronDir(box)).sort(), ['church-app-backup-alpha', 'church-app-backup-beta']);
  assert.equal(entry(join(cronDir(box), 'church-app-backup-alpha')),
    `0 2 * * * root CHURCH_PROJECT=alpha ${box.deploy}/manage.sh backup run --cron >> /var/log/church-app-backup-alpha.log 2>&1`);
  assert.equal(entry(join(cronDir(box), 'church-app-backup-beta')),
    `15 3 * * * root CHURCH_PROJECT=beta ${box.deploy}/manage.sh backup run --cron >> /var/log/church-app-backup-beta.log 2>&1`);
}));

test('unschedule removes only the schedule of its own project', () => withSandbox(async box => {
  await backup(box, ['schedule'], 'alpha');
  await backup(box, ['schedule'], 'beta');
  await backup(box, ['schedule']);
  const result = await backup(box, ['unschedule'], 'alpha');
  assert.equal(result.status, 0, result.out);
  assert.deepEqual(readdirSync(cronDir(box)).sort(), ['church-app-backup', 'church-app-backup-beta']);
  const again = await backup(box, ['unschedule'], 'alpha');
  assert.match(again.out, /Nu există nicio programare/);
  assert.equal(existsSync(join(cronDir(box), 'church-app-backup-beta')), true);
}));

test('a project name that cron or the shell could misread is refused without writing anything', () => withSandbox(async box => {
  for (const bad of ['Alpha', 'a b', 'a;rm', 'a.b', '-x']) {
    const result = await backup(box, ['schedule'], bad);
    assert.notEqual(result.status, 0, bad);
    assert.match(result.out, /CHURCH_PROJECT/, bad);
  }
  assert.deepEqual(readdirSync(cronDir(box)), []);
}));

test('another project warns about an old schedule file without CHURCH_PROJECT, and leaves it to the person', () => withSandbox(async box => {
  mkdirSync(cronDir(box), { recursive: true });
  const old = join(cronDir(box), 'church-app-backup');
  writeFileSync(old, `SHELL=/bin/bash\n0 3 * * * root ${box.deploy}/manage.sh backup run --cron >> /var/log/church-app-backup.log 2>&1\n`);
  for (const action of [['schedule'], ['unschedule']]) {
    const result = await backup(box, action, 'alpha');
    assert.equal(result.status, 0, result.out);
    assert.match(result.out, /Atenție: .*church-app-backup.* nu poartă CHURCH_PROJECT/, action[0]);
    assert.match(result.out, new RegExp(`sudo rm ${old}`), action[0]);
    assert.equal(existsSync(old), true);
  }
  // the default project's own file is not a leftover, and a file that carries the name is not either
  assert.doesNotMatch((await backup(box, ['schedule'])).out, /nu poartă CHURCH_PROJECT/);
  assert.doesNotMatch((await backup(box, ['schedule'], 'beta')).out, /nu poartă CHURCH_PROJECT/);
}));
