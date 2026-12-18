// Run with: node --test src/lib/setup.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL_TAKEN_MESSAGE, setupRedirect, codeFromSearch, SETUP_STEPS, canFinish, canSkip, skippedSteps, splitSkipped, classifyAdminFailure, nextStep, normalizeSetupCode, visibleSteps, settleStep, moveStep } from './setup.ts';
import { DEFAULT_ACCENT_COLOR, DEFAULT_PRIMARY_COLOR } from './theme.ts';
import { NEUTRAL_ACCENT, NEUTRAL_PRIMARY, friendlyError, looksLikeEmail, previewFromSettings, canApplyDomain, domainMessage, leaderGender, leaderProblem, previewValues, primaryColorWarning, cleanDomain, confirmedSetupTarget, validSetupHost, formatSize, classifyDomainApply, todayIso, leaderAddedText } from './setupSteps.ts';

test('nextStep skips done and skipped steps', () => {
  assert.equal(nextStep({}), 'admin');
  assert.equal(nextStep({ admin: 'done', church: 'skipped' }), 'appearance');
  assert.equal(nextStep({ admin: 'done', appearance: 'done' }), 'church');
  const all = Object.fromEntries(SETUP_STEPS.map(step => [step, 'done'])) as Record<string, 'done'>;
  assert.equal(nextStep(all), null);
});

test('normalizeSetupCode accepts lower case and a missing dash', () => {
  assert.equal(normalizeSetupCode('k7qm2xpa'), 'K7QM-2XPA');
  assert.equal(normalizeSetupCode(' k7qm 2xpa '), 'K7QM-2XPA');
  assert.equal(normalizeSetupCode('K7QM-2XPA'), 'K7QM-2XPA');
  assert.equal(normalizeSetupCode('k7q'), 'K7Q');
});

test('canFinish needs admin, church, servants and documents', () => {
  const base = { admin: 'done', church: 'done', servants: 'done', documents: 'done' } as const;
  assert.equal(canFinish(base), true);
  assert.equal(canFinish({ ...base, domain: 'skipped', email: 'skipped' }), true);
  assert.equal(canFinish({ ...base, servants: 'skipped' }), false);
  assert.equal(canFinish({ ...base, documents: undefined }), false);
  assert.equal(canFinish({}), false);
});

test('classifyAdminFailure never retries after a 409 or a 5xx', () => {
  assert.equal(classifyAdminFailure(409, 'Administratorul a fost deja creat.').kind, 'maybe_created');
  assert.equal(classifyAdminFailure(500, '').kind, 'maybe_created');
  assert.equal(classifyAdminFailure(409, EMAIL_TAKEN_MESSAGE).kind, 'retry');
  assert.equal(classifyAdminFailure(403, 'x').kind, 'wrong_code');
  assert.equal(classifyAdminFailure(429, 'Prea multe').kind, 'retry');
});

test('codeFromSearch reads the code and tells when there is none', () => {
  assert.equal(codeFromSearch('?code=k7qm-2xpa'), 'k7qm-2xpa');
  assert.equal(codeFromSearch('?a=1&code=X'), 'X');
  assert.equal(codeFromSearch(''), null);
  assert.equal(codeFromSearch('?other=1'), null);
});

test('setupRedirect lets /login through while setup is required', () => {
  assert.equal(setupRedirect('/login', true), null);
  assert.equal(setupRedirect('/setup', true), null);
  assert.equal(setupRedirect('/', true), '/setup');
  assert.equal(setupRedirect('/dashboard/members', true), '/setup');
});

test('setupRedirect sends /setup to /login once complete and never acts without an answer', () => {
  assert.equal(setupRedirect('/setup', false), '/login');
  assert.equal(setupRedirect('/', false), null);
  assert.equal(setupRedirect('/login', false), null);
  for (const path of ['/', '/setup', '/login']) assert.equal(setupRedirect(path, null), null);
});

test('previewValues falls back to neutral defaults', () => {
  assert.deepEqual(previewValues(), { name: '', shortName: '', primaryColor: '#334155', accentColor: '#b45309', logoUrl: '' });
  assert.equal(previewValues({ primaryColor: 'red;}body{x:y' }).primaryColor, '#334155');
  assert.equal(previewValues({ accentColor: '#12' }).accentColor, '#b45309');
  assert.equal(previewValues({ primaryColor: '#1A2B3C', name: '  Biserica ' }).primaryColor, '#1a2b3c');
  assert.equal(previewValues({ name: '  Biserica ' }).name, 'Biserica');
});

test('domainMessage explains each DNS result in Romanian', () => {
  assert.equal(domainMessage({ resolves: [], matchesServer: null }).tone, 'error');
  assert.match(domainMessage({ resolves: [], matchesServer: null }).text, /nu duce încă nicăieri/);
  assert.equal(domainMessage({ resolves: ['203.0.113.5'], matchesServer: true }).tone, 'ok');
  const other = domainMessage({ resolves: ['203.0.113.9'], matchesServer: false });
  assert.equal(other.tone, 'error');
  assert.match(other.text, /203\.0\.113\.9/);
  assert.equal(domainMessage({ resolves: ['203.0.113.9'], matchesServer: null }).tone, 'warn');
  assert.equal(canApplyDomain({ resolves: [], matchesServer: null }), false);
  assert.equal(canApplyDomain({ resolves: ['203.0.113.9'], matchesServer: false }), false);
  assert.equal(canApplyDomain({ resolves: ['203.0.113.9'], matchesServer: null }), true);
});

test('primaryColorWarning flags a light main color only', () => {
  assert.notEqual(primaryColorWarning('#ffff00'), '');
  assert.equal(primaryColorWarning('#334155'), '');
  assert.equal(primaryColorWarning('nope'), '');
});

test('cleanDomain keeps just the host; the apply failures keep the backend message', () => {
  assert.equal(cleanDomain(' HTTPS://Biserica.Exemplu.ro/setup '), 'biserica.exemplu.ro');
  assert.deepEqual(classifyDomainApply(500, 'x'), { kind: 'restore_failed', message: 'x' });
  assert.equal(classifyDomainApply(502, 'y').kind, 'proxy');
  assert.equal(classifyDomainApply(409, 'z').kind, 'busy_or_dns');
});

test('leaderProblem checks the form before sending', () => {
  const ok = { firstName: 'Ion', lastName: 'Pop', gender: 'M', birthDate: '1980-05-01' } as const;
  assert.equal(leaderProblem(ok, '2026-10-31', true), '');
  // a men-only position implies the gender: the form does not ask it
  assert.equal(leaderProblem({ ...ok, gender: '' }, '2026-10-31', true), '');
  assert.equal(leaderGender({ ...ok, gender: '' }, true), 'M');
  assert.notEqual(leaderProblem({ ...ok, gender: '' }, '2026-10-31', false), '');
  assert.equal(leaderGender({ ...ok, gender: 'F' }, false), 'F');
  assert.notEqual(leaderProblem({ ...ok, birthDate: '2027-01-01' }, '2026-10-31', false), '');
  assert.notEqual(leaderProblem({ ...ok, firstName: ' ' }, '2026-10-31', false), '');
  assert.equal(todayIso(new Date(2026, 0, 5)), '2026-01-05');
});

test('formatSize uses the Romanian decimal comma', () => {
  assert.equal(formatSize(512), '512 B');
  assert.equal(formatSize(1536), '1,5 KB');
});

test('setupRedirect lets the two legal texts through while setup is required', () => {
  assert.equal(setupRedirect('/privacy-policy', true), null);
  assert.equal(setupRedirect('/terms-of-service', true), null);
  assert.equal(setupRedirect('/privacy-policy-x', true), '/setup');
});

test('canSkip refuses the steps the backend requires', () => {
  assert.equal(canSkip('church'), false);
  assert.equal(canSkip('documents'), false);
  assert.equal(canSkip('appearance'), true);
  assert.deepEqual(skippedSteps({ domain: 'skipped', email: 'done', backup: 'skipped' }), ['domain', 'backup']);
});

test('the neutral colors copied into setupSteps match lib/theme.ts', () => {
  assert.equal(NEUTRAL_PRIMARY, DEFAULT_PRIMARY_COLOR);
  assert.equal(NEUTRAL_ACCENT, DEFAULT_ACCENT_COLOR);
});

test('splitSkipped separates what Settings handles from what the server administrator does', () => {
  assert.deepEqual(splitSkipped({ appearance: 'skipped', domain: 'skipped', email: 'skipped', backup: 'skipped', church: 'done' }),
    { settings: ['appearance', 'email'], server: ['domain', 'backup'] });
});

test('friendlyError hides English and network texts', () => {
  assert.equal(friendlyError(new Error('Failed to fetch'), 'x'), 'x');
  assert.equal(friendlyError(new Error('Invalid value'), 'x'), 'x');
  assert.equal(friendlyError(new Error('Adresa nu este validă'), 'x'), 'Adresa nu este validă');
  assert.equal(friendlyError('nope', 'x'), 'x');
});

test('looksLikeEmail and previewFromSettings', () => {
  assert.equal(looksLikeEmail('a@b.ro'), true);
  assert.equal(looksLikeEmail('a@b'), false);
  assert.equal(previewFromSettings(null).primaryColor, '#334155');
  assert.equal(previewFromSettings({ church_name: ' Eu ', church_primary_color: '#112233' }).name, 'Eu');
  assert.equal(classifyDomainApply(502, '').message.includes('păstrate'), false);
});

test("role messages use the role's own name, not the type's title", () => {
  const admin = leaderAddedText('Episcop', 'Păstor de test', true);
  assert.match(admin, /rolul Păstor de test/);
  assert.doesNotMatch(admin, /rolul Episcop/);
  const other = leaderAddedText('Episcop', 'Păstor de test', false);
  assert.match(other, /rolul Păstor de test/);
  assert.match(other, /Episcop a fost adăugat/);
  // An unknown role name is not replaced by the type's title
  assert.doesNotMatch(leaderAddedText('Episcop', null, true), /rolul Episcop/);
});

test('with the proxy managed elsewhere the wizard skips the domain step and uses PUBLIC_URL', () => {
  assert.equal(SETUP_STEPS.includes('domain'), true);
  assert.equal(visibleSteps(true).includes('domain'), false);
  assert.equal(visibleSteps(false).includes('domain'), true);
  assert.deepEqual(visibleSteps(true), SETUP_STEPS.filter(step => step !== 'domain'));
  const upToServants = { admin: 'done', church: 'done', appearance: 'done', servants: 'done' } as const;
  assert.equal(nextStep(upToServants), 'domain');
  assert.equal(nextStep(upToServants, true), 'email');
  const all = Object.fromEntries(SETUP_STEPS.filter(step => step !== 'domain').map(step => [step, 'done'])) as Record<string, 'done'>;
  assert.equal(nextStep(all, true), null);
  // finishing never waits for the domain step
  assert.equal(canFinish({ admin: 'done', church: 'done', servants: 'done', documents: 'done' }), true);
  // and it is not offered later as something to do on the server
  assert.deepEqual(splitSkipped({ email: 'skipped', domain: 'skipped' }, true).server, []);
  assert.deepEqual(splitSkipped({ email: 'skipped', domain: 'skipped' }, false).server, ['domain']);
});

test('a step that is not shown is replaced by the next shown one', () => {
  assert.equal(settleStep('domain', true), 'email');
  assert.equal(settleStep('domain', false), 'domain');
  assert.equal(settleStep('church', true), 'church');
});

test('moving from a step that is not shown goes from the step that is shown instead', () => {
  // current is still "domain" (proxy managed elsewhere): the person sees "email"
  assert.equal(moveStep('domain', 'next', true, true), 'backup');
  assert.equal(moveStep('domain', 'back', true, true), 'servants');
  assert.equal(moveStep('servants', 'next', true, true), 'email');
  assert.equal(moveStep('servants', 'next', false, true), 'domain');
  // the first step is behind the person once the administrator exists
  assert.equal(moveStep('church', 'back', false, true), 'church');
  assert.equal(moveStep('church', 'back', false, false), 'admin');
  assert.equal(moveStep('documents', 'next', true, true), 'documents');
});

test('the setup redirect accepts only a bare hostname', () => {
  assert.ok(validSetupHost('app.exemplu.ro'));
  for (const host of ['exemplu.ro@example.com', 'exemplu.ro:443', '127.0.0.1', 'exemplu.ro/path', 'exemplu.ro?x', 'exemplu.ro#x']) {
    assert.equal(validSetupHost(host), false);
  }
});

test('the setup destination requires the exact HTTPS origin with a confirmed certificate', () => {
  const host = 'app.exemplu.ro';
  const url = `https://${host}`;
  assert.equal(confirmedSetupTarget(host, { url, certificate: true })?.href, url + '/setup');
  assert.equal(confirmedSetupTarget(host, { url, certificate: false }), null);
  for (const other of [url + '.example.com', url + '@example.com', url + '/elsewhere', 'http://' + host, 'javascript:void(0)']) {
    assert.equal(confirmedSetupTarget(host, { url: other, certificate: true }), null);
  }
});
