// Run with: node --test src/components/public/registration/registrationDraft.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAFT_KEY, applyDraft, clearDraft, draftOf, loadDraft, saveDraft } from './registrationDraft.ts';

const empty = () => ({
  lastName: '', firstName: '', birthDate: { day: '', month: '', year: '' }, gender: '', phone: '', email: '',
  children: [] as unknown[], commitmentsAccepted: false, commitmentsSeen: [] as string[], consentAccepted: false, notes: '',
}) as never;
const filled = () => ({ ...(empty() as object), firstName: 'Ana', children: [{ key: 1, firstName: 'Ion' }],
  commitmentsAccepted: true, commitmentsSeen: ['a'], consentAccepted: true }) as never;

function memory() {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}

test('the draft never holds the ticks', () => {
  const draft = draftOf(filled()) as Record<string, unknown>;
  assert.equal('commitmentsAccepted' in draft, false);
  assert.equal('commitmentsSeen' in draft, false);
  assert.equal('consentAccepted' in draft, false);
  assert.equal(draft.firstName, 'Ana');
});

test('a saved draft comes back without ticks, and a tick stored by hand is ignored', () => {
  const store = memory();
  saveDraft(store, filled(), empty());
  const stored = JSON.parse(store.data.get(DRAFT_KEY)!);
  assert.equal(stored.consentAccepted, undefined);
  store.data.set(DRAFT_KEY, JSON.stringify({ ...stored, consentAccepted: true, commitmentsAccepted: true }));
  const restored = loadDraft(store, empty()) as unknown as Record<string, unknown>;
  assert.equal(restored.firstName, 'Ana');
  assert.equal(restored.consentAccepted, false);
  assert.equal(restored.commitmentsAccepted, false);
  assert.deepEqual(restored.children, [{ key: 1, firstName: 'Ion' }]);
});

test('clearing removes it, and an untouched form leaves no draft', () => {
  const store = memory();
  saveDraft(store, filled(), empty());
  clearDraft(store);
  assert.equal(store.data.size, 0);
  saveDraft(store, empty(), empty());
  assert.equal(store.data.size, 0);
});

test('garbage, wrong kinds and unknown fields are ignored; broken storage gives the empty form', () => {
  assert.deepEqual(applyDraft('not json', empty()), empty());
  assert.deepEqual(applyDraft('[1]', empty()), empty());
  const restored = applyDraft(JSON.stringify({ firstName: 5, children: 'x', signature: 'data:...', notes: 'ok' }), empty()) as unknown as Record<string, unknown>;
  assert.equal(restored.firstName, '');
  assert.deepEqual(restored.children, []);
  assert.equal('signature' in restored, false);
  assert.equal(restored.notes, 'ok');
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
  assert.deepEqual(loadDraft(broken, empty()), empty());
  saveDraft(broken, filled(), empty());
  clearDraft(broken);
});
