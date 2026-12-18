import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, closeSync, fstatSync, readSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const deployDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_IP = '203.0.113.9';
const RELEASE = 'REGISTRY=registry.example.test/team\nAPP_VERSION=1.2.3\n';
const NAME = 'Admin Exemplu';
const EMAIL = 'admin@example.test';
const PASSWORD = 'Parola-Secreta-91x';
const KEY = 'registry-key-7f3c9a';

const TOOLS = ['bash', 'sh', 'env', 'sed', 'awk', 'tr', 'head', 'tail', 'cat', 'sort', 'df', 'mktemp', 'rm', 'id', 'dirname',
  'grep', 'mkdir', 'uname', 'printf', 'touch', 'cp', 'mv'];
const which = name => spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();

// Coolify's installer stand-in: records what it got in its environment and its arguments, then marks Coolify installed
const FAKE_INSTALLER = `
printf 'ROOT_USERNAME=%s\\nROOT_USER_EMAIL=%s\\nROOT_USER_PASSWORD=%s\\n' "$ROOT_USERNAME" "$ROOT_USER_EMAIL" "$ROOT_USER_PASSWORD" > "$FAKE_STATE/installer-env"
printf 'args:%s\\n' "$*" >> "$FAKE_STATE/installer.log"
[ -z "\${FAKE_INSTALL_FAIL:-}" ] || exit 1
# FAKE_WRITE_COOLIFY_ENV: writes the account into Coolify's .env the way its installer does (single-quoted values)
if [ -n "\${FAKE_WRITE_COOLIFY_ENV:-}" ]; then
  mkdir -p "$(dirname "$COOLIFY_ENV_FILE")"
  printf "APP_ID=x\\nROOT_USERNAME='%s'\\nROOT_USER_EMAIL='%s'\\nROOT_USER_PASSWORD='%s'\\nDB_USERNAME=coolify\\n" "$ROOT_USERNAME" "$ROOT_USER_EMAIL" "$ROOT_USER_PASSWORD" > "$COOLIFY_ENV_FILE"
fi
echo "Coolify installed"
`;
// curl: logs its arguments; a URL that is a path serves that file (the installer), any other URL is the IP lookup
const FAKE_CURL = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_STATE/curl.log"
url="\${*: -1}"
case "$url" in /*) cat "$url" ;; *) [ -n "\${FAKE_IP:-}" ] || exit 7; printf '%s\\n' "$FAKE_IP" ;; esac
`;
// ufw: logs its arguments; active only with FAKE_UFW_ACTIVE
const FAKE_UFW = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_STATE/ufw.log"
if [ "$1" = status ]; then [ -n "\${FAKE_UFW_ACTIVE:-}" ] && echo "Status: active" || echo "Status: inactive"; fi
exit 0
`;

/** The bootstrap with its neighbours in a temp folder, fakes first in PATH, answers in a file used as the terminal */
function sandbox() {
  const root = mkdtempSync(join(tmpdir(), 'bootstrap-test-'));
  const deploy = join(root, 'deploy');
  const bin = join(root, 'bin');
  const sys = join(root, 'sys');
  const state = join(root, 'state');
  for (const dir of [deploy, bin, sys]) mkdirSync(dir);
  for (const name of ['coolify-bootstrap.sh', 'coolify-compose.sh', 'lib.sh', 'compose.coolify.yml']) copyFileSync(join(deployDir, name), join(deploy, name));
  writeFileSync(join(deploy, 'release.env'), RELEASE);
  copyFileSync(join(deployDir, 'tests', 'fake-docker.sh'), join(bin, 'docker'));
  writeFileSync(join(bin, 'curl'), FAKE_CURL);
  writeFileSync(join(bin, 'ufw'), FAKE_UFW);
  for (const tool of ['docker', 'curl', 'ufw']) chmodSync(join(bin, tool), 0o755);
  for (const tool of TOOLS) if (which(tool)) symlinkSync(which(tool), join(sys, tool));
  writeFileSync(join(root, 'installer.sh'), FAKE_INSTALLER);
  writeFileSync(join(root, 'os-release'), 'ID=ubuntu\nVERSION_ID="24.04"\n');
  const resetState = () => {
    rmSync(state, { recursive: true, force: true });
    mkdirSync(state);
    for (const log of ['docker.log', 'curl.log', 'ufw.log', 'installer.log']) writeFileSync(join(state, log), '');
  };
  resetState();
  const baseEnv = {
    PATH: `${bin}:${sys}`,
    HOME: root,
    FAKE_STATE: state,
    FAKE_DOCKER_STATE: join(state, 'docker'),
    FAKE_DOCKER_LOG: join(state, 'docker.log'),
    FAKE_REGISTRY_KEY: KEY,
    FAKE_IP: SERVER_IP,
    FAKE_UFW_ACTIVE: '1',
    BOOTSTRAP_UID: '0',
    BOOTSTRAP_OS_RELEASE: join(root, 'os-release'),
    BOOTSTRAP_MEM_KB: '8000000',
    BOOTSTRAP_DISK_KB: '50000000',
    BOOTSTRAP_ARCH: 'x86_64',
    BOOTSTRAP_TTY: join(root, 'answers'),
    BOOTSTRAP_IP_LOOKUP_URL: 'https://ip.example.test',
    COOLIFY_INSTALL_URL: join(root, 'installer.sh'),
    COOLIFY_ENV_FILE: join(root, 'coolify', '.env'),
    COOLIFY_ACCOUNT_WAIT_SECONDS: '1',
    WAIT_STEP_SECONDS: '1',
  };
  const run = ({ answers = [NAME, EMAIL, PASSWORD, PASSWORD, KEY], args = [], env = {} } = {}) => {
    writeFileSync(join(root, 'answers'), answers.map(line => `${line}\n`).join(''));
    const script = [join(deploy, 'coolify-bootstrap.sh'), ...args];
    // A first run with stdout and stderr on one file shows the order in which the person sees things
    const combined = join(root, 'combined.txt');
    const fd = openSync(combined, 'w+');
    let seen;
    try {
      spawnSync('bash', script, { env: { ...baseEnv, ...env }, stdio: ['ignore', fd, fd] });
      const data = Buffer.alloc(fstatSync(fd).size);
      let offset = 0;
      while (offset < data.length) {
        const bytes = readSync(fd, data, offset, data.length - offset, offset);
        if (!bytes) throw new Error('Incomplete bootstrap output');
        offset += bytes;
      }
      seen = data.toString('utf8');
    } finally { closeSync(fd); }
    resetState();
    const r = spawnSync('bash', script, { encoding: 'utf8', env: { ...baseEnv, ...env } });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, out: r.stdout + r.stderr, seen };
  };
  const read = name => (existsSync(join(state, name)) ? readFileSync(join(state, name), 'utf8') : '');
  return {
    root, deploy, run, read,
    lines: name => read(name).split('\n').filter(Boolean),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

function withSandbox(body) {
  const box = sandbox();
  try { body(box); } finally { box.cleanup(); }
}

// Asking whether Coolify runs changes nothing; any other docker call does
const nothingRan = box => {
  assert.deepEqual(box.lines('docker.log').filter(line => line !== 'inspect -f {{.State.Running}} coolify'), []);
  assert.deepEqual(box.lines('installer.log'), []);
  assert.deepEqual(box.lines('ufw.log'), []);
};

test('refuses without root, before asking or installing anything', () => withSandbox(box => {
  const r = box.run({ env: { BOOTSTRAP_UID: '1000' } });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /drepturi de administrator/);
  assert.match(r.out, /sudo bash .*coolify-bootstrap\.sh/);
  assert.doesNotMatch(r.out, /Numele dumneavoastră/);
  nothingRan(box);
}));

test('refuses an unsupported system, processor, too little memory or disk, in Romanian', () => withSandbox(box => {
  writeFileSync(join(box.root, 'fedora'), 'ID=fedora\nVERSION_ID="40"\n');
  writeFileSync(join(box.root, 'old-debian'), 'ID=debian\nVERSION_ID="11"\n');
  const refusals = [
    [{ BOOTSTRAP_OS_RELEASE: join(box.root, 'fedora') }, /Sistem neacceptat: fedora 40\. Sunt acceptate Ubuntu 22\.04\+ și Debian 12\+/],
    [{ BOOTSTRAP_OS_RELEASE: join(box.root, 'old-debian') }, /Versiune prea veche: debian 11/],
    [{ BOOTSTRAP_ARCH: 'riscv64' }, /Tip de procesor neacceptat: riscv64/],
    [{ BOOTSTRAP_MEM_KB: '1000000' }, /Memorie insuficientă/],
    [{ BOOTSTRAP_DISK_KB: '15000000' }, /Spațiu liber insuficient: 14 GB\. Sunt necesari cel puțin 20 GB/],
  ];
  for (const [env, pattern] of refusals) {
    const r = box.run({ env });
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.out, pattern);
  }
  nothingRan(box);
}));

test('below 4 GB of memory only warns, and the install goes on', () => withSandbox(box => {
  const r = box.run({ env: { BOOTSTRAP_MEM_KB: '2000000' } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.stderr, /Atenție: serverul are 1953 MB de memorie/);
  assert.ok(box.read('installer-env').length > 0);
}));

test('a fresh server: Coolify gets the account in its environment only, the key goes only to docker login stdin', () => withSandbox(box => {
  const r = box.run();
  assert.equal(r.status, 0, r.out);
  assert.equal(box.read('installer-env'), `ROOT_USERNAME=${NAME}\nROOT_USER_EMAIL=${EMAIL}\nROOT_USER_PASSWORD=${PASSWORD}\n`);
  assert.deepEqual(box.lines('installer.log'), ['args:'], 'the installer runs once, with no arguments');
  // The fake docker accepts only the right key on stdin: a successful login proves it arrived there
  assert.deepEqual(box.lines('docker.log').filter(line => line.startsWith('login')), ['login registry.example.test -u church-client --password-stdin']);
  assert.match(r.out, /Serverul are acces la imaginile aplicației \(registry\.example\.test\)/);
  for (const log of ['docker.log', 'curl.log', 'ufw.log', 'installer.log']) {
    for (const secret of [PASSWORD, KEY]) assert.equal(box.read(log).includes(secret), false, `${log} holds a secret`);
  }
  for (const secret of [PASSWORD, KEY]) assert.equal(r.out.includes(secret), false, 'a secret reached the output');
  assert.ok(box.lines('curl.log').includes(`-fsSL ${join(box.root, 'installer.sh')}`), 'the installer is fetched with curl -fsSL');
}));

test('questions come before the installer, the key after it; the firewall opens 22, 80, 443, 8000, 6001 and 6002', () => withSandbox(box => {
  const r = box.run();
  assert.equal(r.status, 0, r.out);
  const order = ['Numele dumneavoastră', 'Parola', 'Instalez Coolify', 'Cheia de acces', 'Am deschis în firewall'].map(text => r.seen.indexOf(text));
  assert.ok(order.every(i => i >= 0), r.seen);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'steps out of order');
  assert.deepEqual(box.lines('ufw.log'), ['status', 'allow 22/tcp', 'allow 80/tcp', 'allow 443/tcp', 'allow 8000/tcp', 'allow 6001/tcp', 'allow 6002/tcp']);
  assert.match(r.out, /porturile 22, 80, 443, 8000, 6001, 6002/);
}));

test('prints the filled compose file and the next steps with the Coolify address', () => withSandbox(box => {
  const r = box.run();
  assert.equal(r.status, 0, r.out);
  const compose = spawnSync('bash', [join(box.deploy, 'coolify-compose.sh')], { encoding: 'utf8' }).stdout;
  assert.ok(compose.length > 0);
  assert.ok(r.stdout.includes(`-----\n${compose}-----\n`), 'the compose file is printed whole between the markers');
  assert.match(r.stdout, /registry\.example\.test\/team\/church-app-backend/);
  assert.doesNotMatch(r.stdout, /@@/);
  assert.match(r.stdout, /înregistrări DNS de tip A, ambele cu valoarea 203\.0\.113\.9/);
  assert.match(r.stdout, /Nu deschideți\s+domeniul înainte/);
  assert.match(r.stdout, /http:\/\/203\.0\.113\.9:8000 și intrați cu contul Coolify creat acum/);
  assert.match(r.stdout, /apoi Docker Compose\. Lipiți/);
  assert.match(r.stdout, /Backend: https, același domeniu, portul lăsat așa, calea \/api\/v1\./);
  assert.match(r.stdout, /la Path prefixes, alegeți Keep prefixes/);
  assert.match(r.stdout, /Frontend: https, domeniul <domeniu>, portul lăsat așa, fără cale\./);
  assert.match(r.stdout, /Deploy/);
  assert.match(r.stdout, /codul de configurare[\s\S]*Restart/);
  assert.match(r.stdout, /bash .*coolify-bootstrap\.sh --print-compose/);
  const dnsAt = r.stdout.indexOf('DNS');
  assert.ok(dnsAt >= 0 && dnsAt < r.stdout.indexOf(':8000'), 'the DNS step comes before opening Coolify');
}));

test('a mismatched or weak password is asked again', () => withSandbox(box => {
  const r = box.run({ answers: [NAME, EMAIL, 'weakpw7', PASSWORD, 'Other-Pass-123', PASSWORD, PASSWORD, KEY] });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /cel puțin 8 caractere/);
  assert.match(r.out, /Cele două parole nu sunt la fel/);
  assert.equal(r.out.match(/Parola \(nu se vede/g).length, 3);
  assert.equal(box.read('installer-env').includes(`ROOT_USER_PASSWORD=${PASSWORD}\n`), true);
  for (const typed of ['weakpw7', 'Other-Pass-123']) assert.equal(r.out.includes(typed), false);
}));

test('three wrong passwords stop before installing anything', () => withSandbox(box => {
  const r = box.run({ answers: [NAME, EMAIL, PASSWORD, 'x', PASSWORD, 'y', PASSWORD, 'z', KEY] });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /Nu am primit o parolă potrivită/);
  nothingRan(box);
}));

test('Coolify already running: no account questions, no installer, still login, firewall, compose and steps', () => withSandbox(box => {
  mkdirSync(join(box.root, 'coolify'));
  writeFileSync(join(box.root, 'coolify', '.env'), 'APP_ID=x\n');
  const r = box.run({ answers: [KEY], env: { FAKE_COOLIFY_RUNNING: '1' } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /Coolify este deja instalat/);
  assert.doesNotMatch(r.out, /Numele dumneavoastră|Parola/);
  assert.deepEqual(box.lines('installer.log'), []);
  assert.equal(box.lines('curl.log').some(line => line.includes('installer.sh')), false);
  assert.ok(box.lines('docker.log').some(line => line.startsWith('login registry.example.test')));
  assert.ok(box.lines('ufw.log').includes('allow 8000/tcp'));
  assert.match(r.stdout, /church-app-frontend/);
  assert.match(r.stdout, /http:\/\/203\.0\.113\.9:8000/);
}));

test('--print-compose prints the filled file without root and does nothing else', () => withSandbox(box => {
  const r = box.run({ args: ['--print-compose'], env: { BOOTSTRAP_UID: '1000' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.equal(r.stdout, spawnSync('bash', [join(box.deploy, 'coolify-compose.sh')], { encoding: 'utf8' }).stdout);
  assert.match(r.stdout, /image: registry\.example\.test\/team\/church-app-backend:\$\{APP_VERSION:-1\.2\.3\}/);
  nothingRan(box);
}));

test('a release folder with placeholders stops before any question or install', () => withSandbox(box => {
  writeFileSync(join(box.deploy, 'release.env'), 'REGISTRY=<registry>\nAPP_VERSION=<version>\n');
  const r = box.run();
  assert.notEqual(r.status, 0);
  assert.match(r.out, /valori de completat/);
  assert.doesNotMatch(r.out, /Numele dumneavoastră/);
  nothingRan(box);
}));

test('ufw not active: no rule is added and the ports to open elsewhere are named', () => withSandbox(box => {
  const r = box.run({ env: { FAKE_UFW_ACTIVE: '' } });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(box.lines('ufw.log'), ['status']);
  assert.match(r.out, /ufw\) nu este pornit[\s\S]*22, 80, 443, 8000, 6001, 6002/);
}));

test('a refused key and a failed installer stop with a Romanian message', () => withSandbox(box => {
  const refused = box.run({ answers: [NAME, EMAIL, PASSWORD, PASSWORD, 'wrong-key'] });
  assert.notEqual(refused.status, 0);
  assert.match(refused.out, /Cheia de acces a fost refuzată/);
  assert.equal(refused.out.includes('wrong-key'), false);
  assert.deepEqual(box.lines('ufw.log'), [], 'nothing after a refused key');
  const failed = box.run({ env: { FAKE_INSTALL_FAIL: '1' } });
  assert.notEqual(failed.status, 0);
  assert.match(failed.out, /Instalarea Coolify a eșuat/);
}));

test('without a public address the steps keep a placeholder in place of the IP', () => withSandbox(box => {
  const r = box.run({ env: { FAKE_IP: '' } });
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /http:\/\/<adresa-IP-a-serverului>:8000/);
}));

test('a name with diacritics or under 3 characters is refused with a hint, then a plain one is accepted', () => withSandbox(box => {
  const r = box.run({ answers: ['Ștefan Țurcanu', 'Al', 'Stefan Turcanu', EMAIL, PASSWORD, PASSWORD, KEY] });
  assert.equal(r.status, 0, r.out);
  assert.equal(r.out.match(/doar litere fără diacritice/g).length, 2);
  assert.match(box.read('installer-env'), /^ROOT_USERNAME=Stefan Turcanu$/m);
}));

test('no Coolify account after the install: says so in Romanian, opens the firewall, stops before the compose', () => withSandbox(box => {
  const r = box.run({ env: { FAKE_COOLIFY_USERS: '0' } });
  assert.equal(r.status, 1, r.out);
  assert.match(r.stderr, /Coolify nu are încă un cont de administrator/);
  assert.match(r.stderr, /listele de parole furate/);
  assert.match(r.stderr, /domeniul adresei de e-mail nu există/);
  assert.match(r.stderr, /Deschideți ACUM în browser http:\/\/203\.0\.113\.9:8000 și creați contul/);
  assert.match(r.stderr, /rulați din nou: sudo bash .*coolify-bootstrap\.sh/);
  assert.equal(r.out.includes(PASSWORD), false);
  assert.ok(box.lines('ufw.log').includes('allow 8000/tcp'), 'the person must be able to reach the page now');
  assert.doesNotMatch(r.stdout, /church-app-backend/);
  assert.doesNotMatch(r.out, /contul Coolify creat acum/);
  assert.deepEqual(box.lines('docker.log').filter(line => line.startsWith('login')), [], 'no key is asked after a missing account');
}));

test('the account check asks Coolify\'s database for its users', () => withSandbox(box => {
  const r = box.run();
  assert.equal(r.status, 0, r.out);
  assert.ok(box.lines('docker.log').includes('exec coolify-db psql -U coolify -d coolify -tAc select count(*) from users'), box.read('docker.log'));
  assert.match(r.out, /Contul de administrator Coolify există/);
}));

test('Coolify .env present but Coolify not running: the installer runs again with the account', () => withSandbox(box => {
  mkdirSync(join(box.root, 'coolify'));
  writeFileSync(join(box.root, 'coolify', '.env'), 'APP_ID=x\n');
  const r = box.run();
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /O instalare Coolify anterioară nu s-a terminat/);
  assert.deepEqual(box.lines('installer.log'), ['args:']);
  assert.match(box.read('installer-env'), /^ROOT_USER_EMAIL=admin@example\.test$/m);
}));

test('the next steps name every port to open in the provider\'s own firewall', () => withSandbox(box => {
  const r = box.run();
  assert.equal(r.status, 0, r.out);
  assert.match(r.stdout, /furnizorul serverului are un firewall[\s\S]*22 80 443 8000 6001 6002/);
}));

// ---- final review: password symbols and the password left in Coolify's .env ----

test('a password with a symbol outside the allowed set is asked again, and the set is named', () => withSandbox(box => {
  for (const bad of ['Parola&Secreta91', 'Parola|Secreta91', 'Parola$Secreta91', "Parola'Secreta91", 'Parola Secreta-91']) {
    const r = box.run({ answers: [NAME, EMAIL, bad, PASSWORD, PASSWORD, KEY] });
    assert.equal(r.status, 0, r.out);
    assert.equal(r.out.match(/Parola \(nu se vede/g).length, 2, bad);
    assert.match(r.out, /un semn dintre: ! @ % \+ = , \. _ -/);
    assert.equal(box.read('installer-env').includes(`ROOT_USER_PASSWORD=${PASSWORD}\n`), true);
    assert.equal(r.out.includes(bad), false);
  }
}));

test('after the account is confirmed the password is blanked in Coolify\'s .env, the key and the rest stay', () => withSandbox(box => {
  const r = box.run({ env: { FAKE_WRITE_COOLIFY_ENV: '1' } });
  assert.equal(r.status, 0, r.out);
  const env = readFileSync(join(box.root, 'coolify', '.env'), 'utf8');
  assert.equal(env.includes(PASSWORD), false, env);
  assert.match(env, /^ROOT_USER_PASSWORD=$/m);
  assert.match(env, /^ROOT_USER_EMAIL='admin@example\.test'$/m);
  assert.match(env, /^DB_USERNAME=coolify$/m);
  assert.match(r.stdout, /Am șters parola contului Coolify din .*\.env/);
  assert.equal(r.out.includes(PASSWORD), false);
}));

test('without an account the password stays in Coolify\'s .env (Coolify still needs it)', () => withSandbox(box => {
  const r = box.run({ env: { FAKE_WRITE_COOLIFY_ENV: '1', FAKE_COOLIFY_USERS: '0' } });
  assert.notEqual(r.status, 0);
  assert.match(readFileSync(join(box.root, 'coolify', '.env'), 'utf8'), /^ROOT_USER_PASSWORD='.+'$/m);
  assert.doesNotMatch(r.out, /Am șters parola/);
}));
