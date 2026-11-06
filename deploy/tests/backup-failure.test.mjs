import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { withSandbox } from './restore-kit.mjs';

const backup = (box, args, extra = {}) => box.run(args, { command: 'backup', extra });
// The restore sandbox's .env holds two S3 settings out of four, which backup run refuses: these tests use none
const noS3 = box => writeFileSync(box.envPath, box.envText().replace(/^BACKUP_S3_.*\n/gm, ''));
const withS3 = box => writeFileSync(box.envPath, `${box.envText()}BACKUP_S3_ENDPOINT=http://s3.exemplu.ro:9000\nBACKUP_S3_ACCESS_KEY=ACCESS-only-in-env\n`);

test('a failed backup names the logs command with the project', () => withSandbox(async box => {
  noS3(box);
  const plain = await backup(box, [], { FAKE_BACKUP_FAIL: '1' });
  assert.equal(plain.status, 1, plain.out);
  assert.match(plain.out, /Copia de siguranță a eșuat\. Verificați jurnalele serverului: docker compose -p church-app logs backend/);
  const named = await backup(box, [], { FAKE_BACKUP_FAIL: '1', CHURCH_PROJECT: 'alpha' });
  assert.match(named.out, /docker compose -p alpha logs backend/);
}));

test('a backup refused because another one holds the database lock says so, without the generic message', () => withSandbox(async box => {
  noS3(box);
  for (const exit of ['75', '1']) {
    const result = await backup(box, [], { FAKE_BACKUP_BUSY: '1', FAKE_BACKUP_BUSY_EXIT: exit });
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /O altă copie de siguranță rulează chiar acum/, `exit ${exit}`);
    assert.doesNotMatch(result.out, /Verificați jurnalele serverului/, `exit ${exit}`);
  }
  assert.equal(box.volume().length, 0);
}));

test('a scheduled run still writes the backend messages, each with the time', () => withSandbox(async box => {
  noS3(box);
  const result = await backup(box, ['run', '--cron'], { FAKE_BACKUP_FAIL: '1' });
  assert.equal(result.status, 1);
  for (const line of result.out.trim().split('\n')) assert.match(line, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} /, line);
  assert.match(result.out, /Copia de siguranță a eșuat$/m);
}));

test('backup list never prints an S3 key from rclone, and says in Romanian that the bucket could not be read', () => withSandbox(async box => {
  withS3(box);
  const result = await backup(box, ['list'], { FAKE_RCLONE_FAIL: '1', FAKE_RCLONE_LEAK: '1' });
  assert.equal(result.out.includes('keep-this-key'), false, result.out);
  assert.equal(result.out.includes('ACCESS-only-in-env'), false, result.out);
  assert.match(result.out, /Atenție: lista din S3 nu a putut fi citită/);
  assert.match(result.out, /Pe acest server:/);
}));

test('credentials written inside the S3 endpoint address are blanked in what rclone says', () => withSandbox(async box => {
  noS3(box);
  writeFileSync(box.envPath, `${box.envText()}BACKUP_S3_ENDPOINT=https://url-user:url-pass-only-in-env@s3.exemplu.ro\nBACKUP_S3_BUCKET=b1\nBACKUP_S3_ACCESS_KEY=AK1\nBACKUP_S3_SECRET_KEY=SK1\n`);
  for (const args of [['list'], []]) {
    const result = await backup(box, args, { FAKE_RCLONE_FAIL: '1', FAKE_RCLONE_LEAK: '1' });
    assert.equal(result.out.includes('url-pass-only-in-env'), false, result.out);
    assert.equal(result.out.includes('url-user'), false, result.out);
    assert.match(result.out, /https:\/\/\*\*\*@s3\.exemplu\.ro/);
  }
}));
