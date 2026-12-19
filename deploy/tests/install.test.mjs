import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_IP = '203.0.113.9';
const UBUNTU = 'ID=ubuntu\nVERSION_ID="24.04"\n';

const TOOLS = ['bash', 'sh', 'env', 'sed', 'awk', 'tr', 'head', 'tail', 'cat', 'sort', 'df', 'mktemp', 'chmod', 'mv', 'rm', 'id', 'dirname',
  'wc', 'grep', 'mkdir', 'kill', 'git', 'sleep', 'date', 'cp', 'perl', 'openssl', 'curl', 'uname', 'tee', 'cut', 'ls', 'touch', 'basename', 'ln', 'true'];
const which = name => spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();

/** A copy of the install scripts in a temp folder, a fake docker first in PATH, and helpers to run the installer */
function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'install-test-'));
  const deploy = join(root, 'deploy');
  const bin = join(root, 'bin');
  mkdirSync(deploy);
  mkdirSync(bin);
  for (const name of ['install.sh', 'lib.sh', '.env.example', 'compose.yml', 'compose.source.yml']) copyFileSync(join(deployDir, name), join(deploy, name));
  chmodSync(join(deploy, 'install.sh'), 0o755);
  copyFileSync(join(deployDir, 'tests', 'fake-docker.sh'), join(bin, 'docker'));
  chmodSync(join(bin, 'docker'), 0o755);
  // System tools live in their own folder so a test can leave one out (curl, openssl) and see what the installer does
  const sys = join(root, 'sys');
  mkdirSync(sys);
  for (const tool of TOOLS) if (which(tool)) symlinkSync(which(tool), join(sys, tool));
  // the real flock where the system has one (Linux), otherwise the shim (macOS)
  if (which('flock')) symlinkSync(which('flock'), join(sys, 'flock'));
  else {
    copyFileSync(join(deployDir, 'tests', 'flock-shim.sh'), join(bin, 'flock'));
    chmodSync(join(bin, 'flock'), 0o755);
  }
  writeFileSync(join(root, 'os-release'), UBUNTU);
  const log = join(root, 'docker.log');
  writeFileSync(log, '');
  const baseEnv = {
    PATH: `${bin}:${sys}`,
    INSTALL_TTY: join(root, 'no-terminal'),
    HOME: root,
    FAKE_DOCKER_STATE: join(root, 'state'),
    FAKE_DOCKER_LOG: log,
    INSTALL_UID: '0',
    INSTALL_OS_RELEASE: join(root, 'os-release'),
    INSTALL_MEM_KB: '4000000',
    INSTALL_DISK_KB: '50000000',
    INSTALL_SKIP_CHECKS: 'ports',
    WAIT_STEP_SECONDS: '1',
    INSTALL_HEALTH_SECONDS: '3',
  };
  const run = (args = [], env = {}, options = {}) => new Promise(resolve => {
    // detached: a new session, so the child has no controlling terminal (as in a container)
    const child = spawn(join(deploy, 'install.sh'), args, { env: { ...baseEnv, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: Boolean(options.detached) });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { out += chunk; });
    child.on('close', status => resolve({ status, out }));
  });
  return {
    root, deploy, bin, sys, run,
    envPath: join(deploy, '.env'),
    dockerLog: () => readFileSync(log, 'utf8').split('\n').filter(Boolean),
    envText: () => readFileSync(join(deploy, '.env'), 'utf8'),
    envSha: () => createHash('sha256').update(readFileSync(join(deploy, '.env'))).digest('hex'),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

const envValues = text => Object.fromEntries(text.split('\n').filter(line => /^[A-Z_]+=/.test(line)).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
const GENERATED = ['DB_PASSWORD', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'EMAIL_SETTINGS_ENCRYPTION_KEY', 'PUBLIC_CERTIFICATE_VERIFICATION_SECRET', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'];

async function withSandbox(body) {
  const box = sandbox();
  try { await body(box); } finally { box.cleanup(); }
}

/** A port that something is listening on, to prove the busy-port check */
function listenOnFreePort() {
  return new Promise(resolve => {
    const server = createServer().listen(0, '127.0.0.1', () => resolve({ port: server.address().port, close: () => server.close() }));
  });
}

test('refuses without root', () => withSandbox(async box => {
  const result = await box.run(['--from-source', '--ip', SERVER_IP], { INSTALL_UID: '1000' });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /drepturi de administrator/);
  assert.equal(box.dockerLog().length, 0);
  assert.equal(existsSync(box.envPath), false);
}));

test('refuses an unsupported system, too little memory or disk, and busy ports 80 and 443, naming the problem', () => withSandbox(async box => {
  const refusals = async (env, pattern) => {
    const result = await box.run(['--from-source', '--ip', SERVER_IP], env);
    assert.notEqual(result.status, 0, result.out);
    assert.match(result.out, pattern);
    assert.equal(box.dockerLog().length, 0, 'nothing may run before the checks pass');
    assert.equal(existsSync(box.envPath), false);
  };
  writeFileSync(join(box.root, 'old-ubuntu'), 'ID=ubuntu\nVERSION_ID="20.04"\n');
  writeFileSync(join(box.root, 'fedora'), 'ID=fedora\nVERSION_ID="40"\n');
  await refusals({ INSTALL_OS_RELEASE: join(box.root, 'old-ubuntu') }, /ubuntu 20\.04/);
  await refusals({ INSTALL_OS_RELEASE: join(box.root, 'fedora') }, /fedora/);
  await refusals({ INSTALL_MEM_KB: '1000000' }, /Memorie insuficientă/);
  await refusals({ INSTALL_DISK_KB: '2000000' }, /Spațiu liber insuficient/);
  const busy = await listenOnFreePort();
  try {
    await refusals({ INSTALL_SKIP_CHECKS: '', HTTP_PORT: String(busy.port), HTTPS_PORT: '59999' }, new RegExp(`Portul ${busy.port} este ocupat`));
    await refusals({ INSTALL_SKIP_CHECKS: '', HTTP_PORT: '59998', HTTPS_PORT: String(busy.port) }, new RegExp(`Portul ${busy.port} este ocupat`));
  } finally { busy.close(); }
}));

test('generates every secret, each different, in a mode 600 file', () => withSandbox(async box => {
  const result = await box.run(['--from-source', '--ip', SERVER_IP]);
  assert.equal(result.status, 0, result.out);
  assert.equal(statSync(box.envPath).mode & 0o777, 0o600);
  const values = envValues(box.envText());
  for (const key of GENERATED) assert.ok(values[key], `${key} is empty`);
  assert.equal(new Set(GENERATED.map(key => values[key])).size, GENERATED.length, 'two secrets are equal');
  assert.equal(values.DB_USER, 'church_user');
  assert.equal(values.DB_NAME, 'church_db');
  assert.equal(values.PUBLIC_URL, `http://${SERVER_IP}`);
  assert.equal(values.SERVER_PUBLIC_IP, SERVER_IP);
  assert.match(values.APP_VERSION, /^source-/);
  assert.match(values.COMPOSE_FILE ?? box.envText().match(/^COMPOSE_FILE=(.*)$/m)?.[1], /compose\.source\.yml/);
  for (const key of ['JWT_SECRET', 'EMAIL_SETTINGS_ENCRYPTION_KEY']) assert.equal(result.out.includes(values[key]), false, 'a secret was printed');
}));

test('a second run changes no secret and starts nothing new', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  const before = box.envSha();
  const callsBefore = box.dockerLog().length;
  const second = await box.run(['--from-source']);
  assert.equal(second.status, 0, second.out);
  assert.equal(box.envSha(), before);
  const added = box.dockerLog().slice(callsBefore).join('\n');
  assert.doesNotMatch(added, /compose .* up/);
  assert.doesNotMatch(added, /^(build|pull|run) /m);
  assert.doesNotMatch(added, /setup-code/, 'a second run must not issue a new code');
  assert.match(second.out, /Codul a fost deja afișat/);
  assert.match(second.out, /--new-code/);
  assert.doesNotMatch(second.out, /code=/);
  assert.equal(statSync(join(box.deploy, '.setup-code-shown')).mode & 0o777, 0o600);
  const fresh = await box.run(['--new-code']);
  assert.equal(fresh.status, 0, fresh.out);
  assert.match(fresh.out, /setup\?code=ABCD-EFGH-JKLM/);
}));

test('a run interrupted after writing .env resumes with the same secrets', () => withSandbox(async box => {
  const interrupted = await box.run(['--from-source', '--ip', SERVER_IP], { FAKE_FAIL_UP: '1' });
  assert.notEqual(interrupted.status, 0);
  assert.ok(existsSync(box.envPath), '.env must exist after the interruption');
  const before = box.envSha();
  const resumed = await box.run(['--from-source']);
  assert.equal(resumed.status, 0, resumed.out);
  assert.equal(box.envSha(), before);
  assert.match(resumed.out, /Deschideți: /);
}));

test('a wrong registry key stops before anything starts and is not printed', () => withSandbox(async box => {
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=registry.test/acme\nAPP_VERSION=1.0.0\n');
  const secretKey = 'KEY-that-must-never-be-printed';
  const wrong = await box.run(['--ip', SERVER_IP], { REGISTRY_KEY: secretKey, FAKE_REGISTRY_KEY: 'the-right-key' });
  assert.notEqual(wrong.status, 0);
  assert.match(wrong.out, /Cheia de acces a fost refuzată/);
  assert.equal(wrong.out.includes(secretKey), false);
  assert.equal(existsSync(box.envPath), false);
  assert.equal(box.dockerLog().some(line => /^(pull|run|build)|compose .* (up|exec)/.test(line)), false);
  assert.equal(box.dockerLog().join('\n').includes(secretKey), false, 'the key was passed as an argument');
  const right = await box.run(['--ip', SERVER_IP], { REGISTRY_KEY: 'the-right-key', FAKE_REGISTRY_KEY: 'the-right-key' });
  assert.equal(right.status, 0, right.out);
  assert.equal(envValues(box.envText()).REGISTRY, 'registry.test/acme');
}));

test('--from-source prepares and requires the offline index before building without a registry key', () => withSandbox(async box => {
  const scripts = join(box.root, 'backend', 'scripts');
  mkdirSync(scripts, { recursive: true });
  writeFileSync(join(scripts, 'prepare-geodata.sh'), 'echo "# prepare-geodata" >> "$FAKE_DOCKER_LOG"\n');
  const result = await box.run(['--from-source', '--ip', SERVER_IP], { REGISTRY_KEY: '' });
  assert.equal(result.status, 0, result.out);
  assert.equal(box.dockerLog().some(line => line.startsWith('login')), false);
  assert.doesNotMatch(result.out, /Cheia de acces/);
  assert.match(box.dockerLog().join('\n'), /# prepare-geodata\nbuild -t .*backend.* --build-arg REQUIRE_GEODATA=1 /);
}));

test('prints the address and the setup code once the backend is healthy', () => withSandbox(async box => {
  const result = await box.run(['--from-source', '--ip', SERVER_IP]);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /Instalarea s-a încheiat\.\nDeschideți: http:\/\/203\.0\.113\.9\/setup\?code=ABCD-EFGH-JKLM\n/);
  const unhealthy = sandbox();
  try {
    const failed = await unhealthy.run(['--from-source', '--ip', SERVER_IP], { FAKE_HEALTH: 'starting' });
    assert.notEqual(failed.status, 0);
    assert.doesNotMatch(failed.out, /ABCD/);
  } finally { unhealthy.cleanup(); }
}));

test('after setup is complete it prints the state and no code', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  const again = await box.run(['--from-source'], { FAKE_SETUP: 'complete' });
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /deja instalată și configurată/);
  assert.doesNotMatch(again.out, /code=|ABCD/);
}));

test('a re-run after a domain was set prints the address the backend reports, not the old IP', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  const again = await box.run([], { FAKE_SETUP: 'complete', FAKE_PUBLIC_URL: 'https://exemplu.ro' });
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /https:\/\/exemplu\.ro/);
  assert.equal(again.out.includes(SERVER_IP), false);
}));

test('a plain re-run after --from-source shows the state and asks for no key', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  const again = await box.run([], { FAKE_SETUP: 'complete' });
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /deja instalată/);
  assert.equal(box.dockerLog().some(line => line.startsWith('login')), false);
}));

test('memory and disk are checked on the first install only', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  const again = await box.run([], { INSTALL_MEM_KB: '100', INSTALL_DISK_KB: '100', FAKE_SETUP: 'complete' });
  assert.equal(again.status, 0, again.out);
}));

test('refuses to generate new secrets when a database volume exists without .env', () => withSandbox(async box => {
  const result = await box.run(['--from-source', '--ip', SERVER_IP], { FAKE_VOLUME: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /\.env/);
  assert.match(result.out, /docker volume rm church-app_postgres_data/);
  // Without .env, compose down would stop at the required variables of compose.yml: the containers go by their project label
  assert.match(result.out, /docker ps -aq --filter label=com\.docker\.compose\.project=church-app \| xargs -r docker rm -f/);
  assert.doesNotMatch(result.out, /compose -p \S+ down/);
  assert.doesNotMatch(result.out, /manage\.sh restore/);
  assert.equal(existsSync(box.envPath), false);
  assert.equal(box.dockerLog().some(line => /^(build|run|pull)|compose .* up/.test(line)), false);
}));

test('a re-run refuses while an update has not finished, and starts nothing', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  writeFileSync(join(box.deploy, '.update-state'), 'STATE=running\nFROM=1.2.0\nTO=1.3.0\nBACKUP=\n');
  const before = box.dockerLog().length;
  const result = await box.run(['--from-source']);
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /manage\.sh rollback/);
  assert.equal(box.dockerLog().slice(before).some(line => /compose .* up/.test(line)), false);
}));

test('a partial .env keeps what it has and fills only the blanks', () => withSandbox(async box => {
  const example = readFileSync(join(deployDir, '.env.example'), 'utf8')
    .replace(/^JWT_SECRET=$/m, 'JWT_SECRET=keep-this-secret')
    .replace(/^DB_PASSWORD=$/m, 'DB_PASSWORD=keep-this-password')
    .replace(/^APP_VERSION=$/m, 'APP_VERSION=source-local')
    .concat('COMPOSE_FILE=compose.yml:compose.source.yml\n');
  writeFileSync(box.envPath, example, { mode: 0o600 });
  const result = await box.run(['--ip', SERVER_IP]);
  assert.equal(result.status, 0, result.out);
  const values = envValues(box.envText());
  assert.equal(values.JWT_SECRET, 'keep-this-secret');
  assert.equal(values.DB_PASSWORD, 'keep-this-password');
  for (const key of GENERATED) assert.ok(values[key], `${key} is empty`);
  assert.equal(statSync(box.envPath).mode & 0o777, 0o600);
}));

test('the address comes from --ip, then from the lookup, and the lookup failing without a terminal stops with advice', () => withSandbox(async box => {
  writeFileSync(join(box.root, 'ip.txt'), '198.51.100.7\n');
  const found = await box.run(['--from-source'], { INSTALL_IP_LOOKUP_URL: `file://${join(box.root, 'ip.txt')}` });
  assert.equal(found.status, 0, found.out);
  assert.equal(envValues(box.envText()).SERVER_PUBLIC_IP, '198.51.100.7');
  const other = sandbox();
  try {
    writeFileSync(join(other.root, 'ip.txt'), 'not an address\n');
    const failed = await other.run(['--from-source'], { INSTALL_IP_LOOKUP_URL: `file://${join(other.root, 'ip.txt')}` });
    assert.notEqual(failed.status, 0);
    assert.match(failed.out, /--ip/);
    assert.equal(existsSync(other.envPath), false);
  } finally { other.cleanup(); }
}));

test('Docker is installed with the official script when it is missing', () => withSandbox(async box => {
  const fake = readFileSync(join(box.bin, 'docker'), 'utf8');
  rmSync(join(box.bin, 'docker'));
  writeFileSync(join(box.root, 'docker-source'), fake);
  // Fake curl: the Docker script URL yields a script that installs the fake docker; any other URL goes to the real curl
  writeFileSync(join(box.bin, 'curl'), `#!/usr/bin/env bash
echo "$*" >> "${box.root}/curl.log"
out=""; prev=""
for arg in "$@"; do [ "$prev" = "-o" ] && out="$arg"; prev="$arg"; done
case "$*" in
  *get.docker.com*) printf 'cp "${box.root}/docker-source" "${box.bin}/docker"; chmod +x "${box.bin}/docker"\n' > "$out" ;;
  *) exec "${which('curl')}" "$@" ;;
esac
`, { mode: 0o755 });
  const result = await box.run(['--from-source', '--ip', SERVER_IP]);
  assert.equal(result.status, 0, result.out);
  const calls = readFileSync(join(box.root, 'curl.log'), 'utf8').trim().split(/\r?\n/);
  const installer = calls.find(line => line.startsWith('-fsSL '));
  assert.equal(installer?.split(/\s+/)[1], 'https://get.docker.com');
  assert.match(result.out, /Deschideți: /);
}));

test('missing curl or openssl is installed with apt-get, and a failure is stated plainly', () => withSandbox(async box => {
  rmSync(join(box.sys, 'curl'));
  const aptLog = join(box.root, 'apt.log');
  const apt = ok => `#!/usr/bin/env bash
echo "$*" >> "${aptLog}"
${ok ? `ln -sf "${which('curl')}" "${box.sys}/curl"` : 'exit 100'}
`;
  writeFileSync(join(box.bin, 'apt-get'), apt(false), { mode: 0o755 });
  const failed = await box.run(['--from-source', '--ip', SERVER_IP]);
  assert.notEqual(failed.status, 0);
  assert.match(failed.out, /curl/);
  assert.match(failed.out, /Nu am putut instala/);
  assert.equal(box.dockerLog().length, 0);
  writeFileSync(join(box.bin, 'apt-get'), apt(true), { mode: 0o755 });
  const ok = await box.run(['--from-source', '--ip', SERVER_IP]);
  assert.equal(ok.status, 0, ok.out);
  assert.match(readFileSync(aptLog, 'utf8'), /install -y curl ca-certificates openssl/);
}));

test('the registry key is asked for first: no key and no terminal stops before Docker is installed', () => withSandbox(async box => {
  rmSync(join(box.bin, 'docker'));
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=registry.test/acme\nAPP_VERSION=1.0.0\n');
  writeFileSync(join(box.bin, 'curl'), `#!/usr/bin/env bash\necho "$*" >> "${box.root}/curl.log"\nexit 1\n`, { mode: 0o755 });
  const result = await box.run(['--ip', SERVER_IP]);
  assert.notEqual(result.status, 0);
  assert.match(result.out, /REGISTRY_KEY/);
  assert.equal(existsSync(join(box.root, 'curl.log')), false, 'Docker must not be downloaded before the key is known');
}));

test('a /dev/tty with no terminal attached asks for REGISTRY_KEY instead of failing to read', () => withSandbox(async box => {
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=registry.test/acme\nAPP_VERSION=1.0.0\n');
  const result = await box.run(['--ip', SERVER_IP], { INSTALL_TTY: '/dev/tty' }, { detached: true });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /Setați REGISTRY_KEY sau rulați într-un terminal/);
  assert.doesNotMatch(result.out, /Nu am primit cheia/);
}));

test('a key typed at the terminal is used, and a daemon or network failure is not reported as a refused key', () => withSandbox(async box => {
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=registry.test/acme\nAPP_VERSION=1.0.0\n');
  writeFileSync(join(box.root, 'typed-key'), 'the-right-key\n');
  const env = { INSTALL_TTY: join(box.root, 'typed-key'), FAKE_REGISTRY_KEY: 'the-right-key' };
  const down = await box.run(['--ip', SERVER_IP], { ...env, FAKE_DAEMON_DOWN: '1' });
  assert.notEqual(down.status, 0);
  assert.match(down.out, /Docker nu răspunde/);
  assert.doesNotMatch(down.out, /refuzată/);
  const network = await box.run(['--ip', SERVER_IP], { ...env, FAKE_LOGIN_NETWORK: '1' });
  assert.notEqual(network.status, 0);
  assert.match(network.out, /Nu pot contacta registry-ul/);
  assert.doesNotMatch(network.out, /refuzată/);
  const ok = await box.run(['--ip', SERVER_IP], env);
  assert.equal(ok.status, 0, ok.out);
}));

test('the operation lock admits one holder among 12 concurrent attempts and frees itself when the holder is killed', () => withSandbox(async box => {
  const script = `. "${join(box.deploy, 'lib.sh')}"; acquire_lock; echo HELD; sleep 3 9>&-`;
  const attempt = () => new Promise(resolve => {
    const child = spawn('bash', ['-c', script], { env: { PATH: `${box.bin}:${box.sys}`, DEPLOY_DIR: box.deploy }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('close', () => resolve(out.includes('HELD')));
    setTimeout(() => child.kill('SIGKILL'), 1500);
  });
  const results = await Promise.all(Array.from({ length: 12 }, attempt));
  assert.equal(results.filter(Boolean).length, 1);
  const holder = spawn('bash', ['-c', script], { env: { PATH: `${box.bin}:${box.sys}`, DEPLOY_DIR: box.deploy }, stdio: 'ignore' });
  await new Promise(resolve => setTimeout(resolve, 600));
  holder.kill('SIGKILL');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(await attempt(), true, 'a killed holder must not leave the lock taken');
}));

test('a stale setup-code marker does not survive a fresh install', () => withSandbox(async box => {
  writeFileSync(join(box.deploy, '.setup-code-shown'), '');
  const result = await box.run(['--from-source', '--ip', SERVER_IP]);
  assert.equal(result.status, 0, result.out);
  assert.match(result.out, /setup\?code=ABCD-EFGH-JKLM/);
}));

test('the code is printed before the marker is written', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  rmSync(join(box.deploy, '.setup-code-shown'));
  mkdirSync(join(box.deploy, '.setup-code-shown'));
  const result = await box.run([]);
  assert.match(result.out, /setup\?code=ABCD-EFGH-JKLM/, 'the code must reach the screen even if the marker cannot be written');
}));

test('says so when the backend cannot report its address', () => withSandbox(async box => {
  assert.equal((await box.run(['--from-source', '--ip', SERVER_IP])).status, 0);
  const again = await box.run([], { FAKE_SETUP: 'complete' });
  assert.match(again.out, /Nu am putut afla adresa curentă/);
  assert.ok(again.out.split(/\s+/).includes(`http://${SERVER_IP}`));
}));

test('a placeholder release.env counts as missing', () => withSandbox(async box => {
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=<registry>\nAPP_VERSION=<version>\n');
  const result = await box.run(['--ip', SERVER_IP], { REGISTRY_KEY: 'k' });
  assert.notEqual(result.status, 0);
  assert.match(result.out, /--from-source/);
  assert.match(result.out, /etichet/);
  assert.doesNotMatch(box.dockerLog().join('\n'), /pull|login/);
}));
