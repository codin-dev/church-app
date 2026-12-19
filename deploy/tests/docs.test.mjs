import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const guideDir = join(root, 'docs', 'guide');

// Domains allowed in the guides: the reserved example names plus the tools the guides point to.
const ALLOWED_DOMAINS = [
  'exemplu.ro', // also matches every subdomain, for example app.exemplu.ro
  'example.com',
  'ghcr.io',
  'github.com',
  'www.geoapify.com', // provider terms and pricing
  'docs.tomtom.com', // provider terms and usage limits
  'hetzner.com',
  'docs.hetzner.com',
  'coolify.io',
  'letsencrypt.org',
  'api.ipify.org',
  'docker.com',
  'docs.docker.com',
  'backblazeb2.com', // the S3 endpoints of the backup example, s3.<region>.backblazeb2.com
  'sslip.io', // the temporary addresses Coolify pre-fills, which the guides say to replace
  'gist.githubusercontent.com', // where the app reads the public update feed
];
// IPv4 addresses allowed in the guides: the documentation range 203.0.113.0/24 plus local placeholders.
const ALLOWED_IPV4_PREFIXES = ['203.0.113.'];
const ALLOWED_IPV4_EXACT = ['127.0.0.1', '0.0.0.0'];

const GUIDES = ['install-hetzner', 'install-any-server', 'update-rollback', 'backup-restore', 'troubleshooting']
  .map((name) => join(guideDir, `${name}.md`));
const aiDir = join(guideDir, 'ai');
const OPERATOR = join(aiDir, 'OPERATOR.md');
// The Coolify path: the people guide lives next to the compose file, its parts and the migration in docs/guide
const COOLIFY_GUIDE = join(root, 'deploy', 'COOLIFY.md');
const COOLIFY_GUIDES = [
  COOLIFY_GUIDE,
  join(guideDir, 'coolify-restore-by-hand.md'),
  join(guideDir, 'migrate-existing.md'),
  join(aiDir, 'migrate-existing.md'),
];

// Variables the AI reference must name even though .env.example does not list them
const EXTRA_VARIABLES = [
  'BACKUP_S3_ENDPOINT', 'BACKUP_S3_BUCKET', 'BACKUP_S3_ACCESS_KEY', 'BACKUP_S3_SECRET_KEY', 'BACKUP_S3_REGION',
  'UPDATE_HEALTH_SECONDS', 'REGISTRY_KEY', 'REGISTRY_USER',
];

function read(path) {
  assert.ok(existsSync(path), `missing file: ${relative(root, path)}`);
  return readFileSync(path, 'utf8');
}

function markdownFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return markdownFiles(full);
    return entry.endsWith('.md') ? [full] : [];
  });
}

// The AI reference: OPERATOR.md is the entry point, the other files of docs/guide/ai/ continue it
function operatorText() {
  read(OPERATOR);
  const files = [OPERATOR, ...markdownFiles(aiDir).filter((f) => f !== OPERATOR).sort()];
  return files.map((f) => readFileSync(f, 'utf8')).join('\n');
}

function allGuideFiles() {
  return [...new Set([...markdownFiles(guideDir), ...GUIDES, OPERATOR, ...COOLIFY_GUIDES])];
}

// Every variable compose.coolify.yml reads (${NAME...}) plus the routing keys Coolify reads (SERVICE_URL_<NAME>_<PORT>)
function coolifyVariables() {
  const text = readFileSync(join(root, 'deploy', 'compose.coolify.yml'), 'utf8');
  return [...new Set([
    ...[...text.matchAll(/\$\{([A-Z_][A-Z0-9_]*)/g)].map((m) => m[1]),
    ...[...text.matchAll(/^\s+(SERVICE_URL_[A-Z0-9_]+):/gm)].map((m) => m[1]),
  ])];
}

// Reads the COMMANDS array of manage.sh: [{ name, words, flags }]
function manageCommands() {
  const script = readFileSync(join(root, 'deploy', 'manage.sh'), 'utf8');
  const block = script.match(/COMMANDS=\(([\s\S]*?)\n\)/);
  assert.ok(block, 'COMMANDS array not found in manage.sh');
  const entries = [...block[1].matchAll(/"([^"|]+)\|([^"]*)"/g)];
  assert.ok(entries.length > 0, 'COMMANDS is empty');
  return entries.map(([, name, description]) => {
    const usage = description.slice(description.indexOf(':') + 1).replace(/<[^>]*>|\[[^\]]*\]/g, ' ');
    const tokens = usage.split(/[\s,]+/).filter(Boolean);
    return {
      name,
      words: tokens.filter((t) => /^[a-z]+$/.test(t) && t !== name),
      flags: [...description.matchAll(/--[a-z][a-z-]*/g)].map((m) => m[0]),
    };
  });
}

function envVariables() {
  const text = readFileSync(join(root, 'deploy', '.env.example'), 'utf8');
  return [...text.matchAll(/^([A-Z_][A-Z0-9_]*)=/gm)].map((m) => m[1]);
}

const includesWord = (text, word) => text.split(/[^A-Za-z0-9_-]+/).includes(word);

// Joins shell lines continued with a trailing backslash
const joinContinuations = (text) => text.replace(/\\\r?\n\s*/g, ' ');

// Pieces of a markdown text that hold commands: fenced blocks, inline code, and lines starting with $, sudo or ./
function codeSegments(text) {
  const segments = [];
  const prose = text.replace(/^(```|~~~)[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm, (_, __, body) => {
    segments.push(joinContinuations(body));
    return '';
  });
  for (const line of prose.split('\n')) {
    for (const [, code] of line.matchAll(/`([^`\n]+)`/g)) segments.push(code);
    const trimmed = line.trim();
    if (/^(\$|sudo\s|\.\/)/.test(trimmed)) segments.push(trimmed);
  }
  return segments;
}

const callRegex = (name, rest = '') => new RegExp(`manage\\.sh\\s+${name}\\b${rest}`);

// Does a code segment call "manage.sh <command> <word>" (word is a subcommand or a flag)?
function showsCommandWord(segments, command, word) {
  if (word.startsWith('--')) {
    // Flag: the call and the flag on the same line, or anywhere in the same code block
    return segments.some((seg) => new RegExp(`manage\\.sh\\s+${command}\\b[\\s\\S]*?(^|\\s)${word}(?![\\w-])`).test(seg));
  }
  return segments.some((seg) => callRegex(command, `\\s+${word}\\b`).test(seg));
}

// Text of the sections whose heading mentions exit codes (and, when given, also matches only)
function exitCodeSections(text, only = /./) {
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const heading = lines[i].match(/^(#{1,6})\s+(.*)$/);
    if (!heading || !/exit code|cod de ie[sș]ire/i.test(heading[2]) || !only.test(heading[2])) continue;
    let end = i + 1;
    while (end < lines.length) {
      const next = lines[end].match(/^(#{1,6})\s/);
      if (next && next[1].length <= heading[1].length) break;
      end += 1;
    }
    out.push(...lines.slice(i + 1, end));
  }
  return out;
}

// The exit code a line explains, or null. See EXIT_CODE_FORMAT.
function exitCodeOf(line) {
  const match = line.match(/^\s*(?:\|\s*|[-*]\s+|\d+\.\s+(?=[`*]|cod|exit))?(?:\*\*|`)*\s*(?:(?:exit\s+code|cod)\s*:?\s*)?(?:\*\*|`)*(\d)(?!\d)/i);
  return match ? Number(match[1]) : null;
}

const EXIT_CODE_FORMAT = 'Put a section whose heading contains "Exit code" or "Cod de ieșire" and the word "update". In it, start each line (table row, list item or plain line) with the code, optionally in bold or backticks, optionally after "Cod" or "Exit code", for example "| 3 |", "- `3`: ..." or "**Exit code 3**: ...". Code 3 needs two lines: one mentioning rollback/revenire, one mentioning nimic/nothing.';

function exitCodeProblems(text, only) {
  const lines = exitCodeSections(text, only);
  const byCode = (code) => lines.filter((l) => exitCodeOf(l) === code);
  const problems = [];
  for (const code of [0, 1, 2]) if (byCode(code).length < 1) problems.push(`no line for exit code ${code}`);
  const three = byCode(3);
  const failed = three.filter((l) => /rollback|revenir/i.test(l));
  const untouched = three.filter((l) => /nimic|nothing/i.test(l));
  if (!failed.length || !untouched.length || !three.some((l) => failed.includes(l)) || three.length < 2
    || !failed.some((a) => untouched.some((b) => a !== b))) {
    problems.push('exit code 3 needs two different lines (rollback failed; nothing changed)');
  }
  return problems;
}

function relativeLinks(text) {
  const targets = [
    ...[...text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)].map((m) => m[1]),
    ...[...text.matchAll(/^\s*\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+.*)?$/gm)].map((m) => m[1]),
  ];
  return targets.filter((t) => !/^([a-z][a-z0-9+.-]*:|#)/i.test(t));
}

const SECRET_PRINTERS = /\b(?:cat|less|more|head|tail|bat)\s+(?:\S*\/)?\.env(?!\.example)(?![\w-])/;

function inspectWithoutFormat(text) {
  return joinContinuations(text).split('\n').filter((l) => /docker\s+inspect/.test(l) && !/--format|\s-f[\s=]/.test(l));
}

test('docs matchers self-test', () => {
  // Commands are only taken from code
  const segs = codeSegments('Scriptul manage.sh este simplu.\n\n`manage.sh domain set app.exemplu.ro --yes`\n\n```bash\n./manage.sh update \\\n  --allow-downgrade\n```\n$ manage.sh rollback');
  assert.ok(showsCommandWord(segs, 'domain', 'set'));
  assert.ok(showsCommandWord(segs, 'domain', '--yes'));
  assert.ok(showsCommandWord(segs, 'update', '--allow-downgrade'));
  assert.ok(!showsCommandWord(segs, 'rollback', '--yes'));
  assert.ok(!segs.some((s) => /manage\.sh\s+este/.test(s)));
  assert.ok(!showsCommandWord(codeSegments('Alegeți să set manage.sh domain acum.'), 'domain', 'set'));
  assert.ok(!showsCommandWord(codeSegments('We show the list of backups.'), 'backup', 'list'));
  // Exit codes
  for (const ok of ['| 3 |', '| **3** |', '| Cod 0 |', '1. `0`: ok', '- Exit code 0: ok', '| 3 (revenirea a eșuat) |', '- `3` – x', '0: x', '**Exit code 2**: x']) {
    assert.notEqual(exitCodeOf(ok), null, `must match: ${ok}`);
  }
  for (const no of ['Codul este 3', 'Rulați de 3 ori', '| Cod | Sens |', '30 de secunde']) assert.equal(exitCodeOf(no), null, `must not match: ${no}`);
  const good = '## Exit codes\n| 0 | ok |\n| 1 | x |\n| 2 | y |\n| 3 | rollback failed |\n| 3 | nothing changed |\n## Other\n';
  assert.deepEqual(exitCodeProblems(good), []);
  assert.notDeepEqual(exitCodeProblems(good.replace('nothing changed', 'also rollback')), []);
  assert.notDeepEqual(exitCodeProblems(good.replace('## Exit codes', '## Notes')), []);
  const other = '## Exit codes of restore\n| 0 | ok |\n| 1 | x |\n| 2 | y |\n## Exit codes of update\n| 3 | rollback failed |\n| 3 | nothing changed |\n';
  assert.deepEqual(exitCodeProblems(other), []);
  assert.notDeepEqual(exitCodeProblems(other, /\bupdate\b/), []);
  // Links, secrets, inspect
  assert.deepEqual(relativeLinks('[a](x.md "t") [b](https://exemplu.ro) [c](#y) [d](../z.md#q)\n[e]: w.md'), ['x.md', '../z.md#q', 'w.md']);
  assert.ok(SECRET_PRINTERS.test('cat deploy/.env') && SECRET_PRINTERS.test('less ./.env') && SECRET_PRINTERS.test('cat /opt/x/.env'));
  assert.ok(!SECRET_PRINTERS.test('cat deploy/.env.example'));
  assert.equal(inspectWithoutFormat('docker inspect x').length, 1);
  assert.equal(inspectWithoutFormat('docker inspect \\\n  --format "{{.State}}" x').length, 0);
});

test('every manage.sh command is documented for people and in the AI reference', () => {
  const guides = codeSegments(GUIDES.map(read).join('\n'));
  const operator = codeSegments(operatorText());
  for (const { name } of manageCommands()) {
    assert.ok(guides.some((s) => callRegex(name).test(s)), `no people guide shows "manage.sh ${name}" in code`);
    assert.ok(operator.some((s) => callRegex(name).test(s)), `the AI reference (docs/guide/ai/) does not show "manage.sh ${name}" in code`);
  }
});

test('every subcommand and flag of manage.sh help is in the AI reference', () => {
  const operator = codeSegments(operatorText());
  const commands = manageCommands();
  const needed = new Set(commands.flatMap(({ words, flags }) => [...words, ...flags]));
  for (const word of ['schedule', 'unschedule', 'list', 'set', 'clear', 'show', 'restart', '--yes', '--allow-downgrade']) {
    assert.ok(needed.has(word), `"${word}" no longer appears in manage.sh COMMANDS`);
  }
  for (const { name, words, flags } of commands) {
    for (const word of [...words, ...flags]) {
      assert.ok(showsCommandWord(operator, name, word), `the AI reference (docs/guide/ai/) does not show "manage.sh ${name} ... ${word}" in code`);
    }
  }
});

test('every variable of deploy/.env.example is in the AI reference', () => {
  const operator = operatorText();
  for (const name of [...new Set([...envVariables(), ...EXTRA_VARIABLES])]) {
    assert.ok(includesWord(operator, name), `the AI reference (docs/guide/ai/) does not mention ${name}`);
  }
});

test('the update exit codes are explained', () => {
  // Only the update section counts: the exit codes of other commands must not stand in for it
  const updateSection = /\bupdate\b/;
  for (const file of [join(aiDir, 'update-rollback.md'), join(guideDir, 'update-rollback.md')]) {
    const problems = exitCodeProblems(read(file), updateSection);
    assert.deepEqual(problems, [], `${relative(root, file)}: ${problems.join('; ')}. Accepted format: ${EXIT_CODE_FORMAT}`);
  }
});

test('OPERATOR.md links every other file of the AI reference', () => {
  const links = relativeLinks(read(OPERATOR)).map((t) => resolve(aiDir, t.split('#')[0]));
  for (const file of markdownFiles(aiDir).filter((f) => f !== OPERATOR)) {
    assert.ok(links.includes(file), `OPERATOR.md does not link ${relative(root, file)}`);
  }
});

test('every relative link in the guides resolves', () => {
  const files = [...allGuideFiles().filter(existsSync), join(root, 'README.md')];
  read(join(guideDir, 'README.md'));
  const broken = [];
  let checked = 0;
  for (const file of files) {
    for (const target of relativeLinks(readFileSync(file, 'utf8'))) {
      const path = target.split('#')[0];
      if (!path) continue;
      checked += 1;
      if (!existsSync(resolve(dirname(file), path))) broken.push(`${relative(root, file)} -> ${target}`);
    }
  }
  assert.ok(checked > 0, 'no relative links were found, the check would be empty');
  assert.deepEqual(broken, []);
});

test('manage.sh is only called with known commands', () => {
  const known = new Set([...manageCommands().map((c) => c.name), 'help']);
  for (const file of allGuideFiles().filter(existsSync)) {
    for (const seg of codeSegments(readFileSync(file, 'utf8'))) {
      for (const [, word] of seg.matchAll(/manage\.sh\s+([A-Za-z][\w-]*)/g)) {
        assert.ok(known.has(word), `${relative(root, file)} calls unknown "manage.sh ${word}"`);
      }
    }
  }
});

test('no guide prints secrets', () => {
  for (const file of allGuideFiles().filter(existsSync)) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(joinContinuations(text), SECRET_PRINTERS, `${relative(root, file)} prints .env`);
    assert.deepEqual(inspectWithoutFormat(text), [], `${relative(root, file)}: docker inspect without --format`);
  }
});

test('guides use only reserved example names', () => {
  const tlds = 'ro|com|io|org|net|dev|eu|app|cloud|de|fi|info';
  const domain = new RegExp(`\\b(?:[a-z0-9-]+\\.)+(?:${tlds})\\b`, 'gi');
  const allowed = (host) => ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  const problems = [];
  for (const file of allGuideFiles().filter(existsSync)) {
    const text = readFileSync(file, 'utf8');
    for (const [host] of text.matchAll(domain)) if (!allowed(host.toLowerCase())) problems.push(`${relative(root, file)}: domain ${host}`);
    for (const [ip] of text.matchAll(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g)) {
      if (!ALLOWED_IPV4_EXACT.includes(ip) && !ALLOWED_IPV4_PREFIXES.some((p) => ip.startsWith(p))) problems.push(`${relative(root, file)}: IP ${ip}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('the Coolify guides exist and the guide index links them', () => {
  for (const file of COOLIFY_GUIDES) read(file);
  const index = relativeLinks(read(join(guideDir, 'README.md'))).map((t) => resolve(guideDir, t.split('#')[0]));
  for (const file of COOLIFY_GUIDES.filter((f) => dirname(f) !== aiDir)) {
    assert.ok(index.includes(file), `docs/guide/README.md does not link ${relative(root, file)}`);
  }
});

test('every variable of compose.coolify.yml is in the AI reference', () => {
  const operator = operatorText();
  const names = coolifyVariables();
  assert.ok(names.includes('SERVICE_HEX_64_EMAILKEY') && names.includes('SERVICE_URL_BACKEND_3000'), 'compose.coolify.yml variables not found');
  for (const name of names) assert.ok(includesWord(operator, name), `the AI reference (docs/guide/ai/) does not mention ${name}`);
});

test('the people guides map every Coolify secret to its name in the kit', () => {
  const secrets = coolifyVariables().filter((n) => /^SERVICE_(PASSWORD|HEX)_/.test(n));
  assert.equal(secrets.length, 5);
  for (const file of [COOLIFY_GUIDE, join(guideDir, 'migrate-existing.md')]) {
    const text = read(file);
    for (const name of [...secrets, 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']) {
      assert.ok(includesWord(text, name), `${relative(root, file)} does not name ${name}`);
    }
  }
});

test('no guide describes the removed Raw-mode Coolify path', () => {
  for (const file of [...allGuideFiles().filter(existsSync), join(root, 'README.md')]) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /APP_DOMAIN must be|domain is (the )?`?APP_DOMAIN|\bROUTER_NAME\b|Raw mode|deploy file as-is/, `${relative(root, file)} still describes the Raw-mode path`);
  }
});

// Messages the Coolify guides quote, and the file that prints each one: the quote must stay word for word
const QUOTED_MESSAGES = [
  ['Cod de configurare (valabil până la următoarea pornire)', 'backend/src/index.ts'],
  ['Coolify a tăiat prefixul', 'backend/src/middleware/restorePrefix.ts'],
  ['În Coolify, la Backend, alegeți „Path prefixes: Keep prefixes”.', 'backend/src/middleware/restorePrefix.ts'],
  ['EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.', 'backend/src/config/startupChecks.ts'],
  ['Coolify nu a dat adresa site-ului: serviciul Frontend nu are domeniu.', 'backend/src/config/publicUrl.ts'],
  ['Adresa site-ului primită de la Coolify are port: ', 'backend/src/config/publicUrl.ts'],
  ['Adresa site-ului primită de la Coolify nu este validă: ', 'backend/src/config/publicUrl.ts'],
  ['Descarcă kitul de recuperare', 'frontend/src/components/settings/RecoveryKitCard.tsx'],
  ['Descărcați kitul de recuperare și păstrați-l în afara serverului.', 'frontend/src/components/settings/RecoveryKitBanner.tsx'],
  ['Contul de administrator Coolify există.', 'deploy/coolify-bootstrap.sh'],
  ['Serverul are acces la imaginile aplicației (', 'deploy/coolify-bootstrap.sh'],
  ['Pașii următori, în ordine:', 'deploy/coolify-bootstrap.sh'],
  ['ATENȚIE: Coolify nu are încă un cont de administrator, ', 'deploy/coolify-bootstrap.sh'],
  ['Nu găsesc un terminal pentru întrebări. Rulați comanda direct în fereastra conexiunii la server.', 'deploy/coolify-bootstrap.sh'],
  ['Coolify este deja instalat pe acest server; nu îl instalez din nou și nu creez alt cont.', 'deploy/coolify-bootstrap.sh'],
  ['✅ Migrations completed successfully', 'backend/docker-entrypoint.sh'],
  ['# În Coolify: ', 'backend/src/setup/recoveryKit.ts'],
];

test('the Coolify guides quote the messages word for word', () => {
  const guides = COOLIFY_GUIDES.map(read).join('\n') + operatorText();
  for (const [message, source] of QUOTED_MESSAGES) {
    assert.ok(read(join(root, source)).includes(message), `${source} no longer prints: ${message}`);
    assert.ok(guides.includes(message), `no Coolify guide quotes: ${message}`);
  }
});
