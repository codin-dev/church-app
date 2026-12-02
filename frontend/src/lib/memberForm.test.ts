// Run with: node --test src/lib/memberForm.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Member } from '../types/index.ts';
import {
  emptyMemberForm,
  formToPayload,
  memberToForm,
  normalizePhoneInForm,
  validateMemberSection,
} from './memberForm.ts';

const baseMember = {
  id: 1,
  first_name: 'Ion',
  last_name: 'Exemplu',
  full_name: 'Exemplu Ion',
  birth_date: '1990-05-10',
  gender: 'M',
  marital_status: 'S',
  is_registered_member: true,
  member_status: 'active',
} as Member;

test('memberToForm keeps the calendar day of ISO dates', () => {
  const form = memberToForm({ ...baseMember, birth_date: '1990-05-10T00:00:00.000Z', member_since: undefined });
  assert.equal(form.birth_date, '1990-05-10');
  assert.equal(form.member_since, '');
});

test('memberToForm turns numbers and missing values into strings', () => {
  const form = memberToForm({ ...baseMember, address_floor: 3, email: undefined });
  assert.equal(form.address_floor, '3');
  assert.equal(form.email, '');
  assert.equal(form.is_registered_member, true);
});

test('formToPayload sends only the requested sections', () => {
  const payload = formToPayload(
    { ...emptyMemberForm(true), first_name: 'Ion', email: 'ion@example.com', phone_number: '' },
    ['contact'],
  );
  assert.deepEqual(Object.keys(payload).sort(), ['email']);
});

test('formToPayload drops spouse fields when not married', () => {
  const payload = formToPayload({ ...emptyMemberForm(true), marital_status: 'S', spouse_name: 'Ana' }, ['personal']);
  assert.equal('spouse_name' in payload, false);
});

test('formToPayload keeps spouse fields when married', () => {
  const payload = formToPayload({ ...emptyMemberForm(true), marital_status: 'M', spouse_name: 'Ana' }, ['personal']);
  assert.equal(payload.spouse_name, 'Ana');
});

test('formToPayload drops membership fields for a dependent', () => {
  const payload = formToPayload({ ...emptyMemberForm(false), member_since: '2020-01-01' }, ['church']);
  assert.equal('member_since' in payload, false);
  assert.equal('member_method' in payload, false);
});

test('formToPayload turns floor and apartment into numbers', () => {
  const payload = formToPayload({ ...emptyMemberForm(true), address_floor: '3', address_appartment_no: '' }, ['address']);
  assert.equal(payload.address_floor, 3);
  assert.equal('address_appartment_no' in payload, false);
});

test('formToPayload never sends the registration flag', () => {
  const payload = formToPayload(emptyMemberForm(true), ['personal', 'contact', 'address', 'church', 'notes']);
  assert.equal('is_registered_member' in payload, false);
});

test('validateMemberSection requires the basic personal fields', () => {
  assert.equal(validateMemberSection('personal', emptyMemberForm(false)), 'Completează prenumele.');
  const ok = { ...emptyMemberForm(false), first_name: 'Ion', last_name: 'Exemplu', birth_date: '2015-02-01', gender: 'M' as const };
  assert.equal(validateMemberSection('personal', ok), null);
  assert.equal(validateMemberSection('personal', { ...ok, last_name: ' ' }), 'Completează numele.');
  assert.equal(validateMemberSection('personal', { ...ok, birth_date: '' }), 'Completează data nașterii.');
  assert.equal(validateMemberSection('personal', { ...ok, gender: '' }), 'Alege genul.');
  assert.equal(validateMemberSection('personal', { ...ok, birth_date: '2999-01-01' }), 'Data nașterii nu poate fi în viitor.');
});

test('validateMemberSection rejects a phone it cannot fix', () => {
  assert.equal(
    validateMemberSection('contact', { ...emptyMemberForm(true), phone_number: '12' }),
    'Format invalid. Folosiți formatul: +40XXXXXXXXX',
  );
  assert.equal(validateMemberSection('contact', { ...emptyMemberForm(true), phone_number: '0712345678' }), null);
});

test('normalizePhoneInForm fixes a local Romanian number', () => {
  assert.equal(normalizePhoneInForm({ ...emptyMemberForm(true), phone_number: '0712345678' }).phone_number, '+40712345678');
});

test('validateMemberSection checks the email shape', () => {
  assert.equal(
    validateMemberSection('contact', { ...emptyMemberForm(true), email: 'nu-e-email' }),
    'Adresa de email nu este validă.',
  );
});

test('formToPayload clears a text field that was emptied while editing', () => {
  const original = { ...emptyMemberForm(true), email: 'vechi@example.com', notes: 'notă', address_street: 'Str. Veche' };
  const edited = { ...original, email: '', notes: '', address_street: '' };
  const payload = formToPayload(edited, ['contact', 'notes', 'address'], original);
  assert.equal(payload.email, '');
  assert.equal(payload.notes, '');
  assert.equal(payload.address_street, '');
});

test('formToPayload leaves out fields that were already empty, and dates and numbers it cannot clear', () => {
  const original = { ...emptyMemberForm(true), baptism_date: '2001-01-01', address_floor: '2' };
  const edited = { ...original, baptism_date: '', address_floor: '' };
  const payload = formToPayload(edited, ['church', 'address'], original);
  assert.deepEqual(Object.keys(payload), []);
});
