// Run with: node --test src/lib/dashboardActivity.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { activityKind } from './dashboardActivity.ts';

const can = (granted: string[]) => (permission: string) => granted.includes(permission);

test('an activation request links to its list for an approver', () => {
  assert.deepEqual(activityKind('account_claim', can(['approve_account_claims'])),
    { label: 'Activare cont', href: '/dashboard/account-claims' });
});

test('an activation request has no link without the approval right', () => {
  assert.deepEqual(activityKind('account_claim', can([])), { label: 'Activare cont', href: null });
});

test('registration and certificate requests keep their labels and link to their lists', () => {
  assert.deepEqual(activityKind('registration', can(['view_registrations'])),
    { label: 'Înregistrare', href: '/dashboard/registrations?status=pending&year=all' });
  assert.deepEqual(activityKind('certificate', can(['issue_certificates'])), { label: 'Adeverință', href: '/dashboard/requests?status=pending&year=all' });
});

test('staff activity does not link to a list the viewer cannot access', () => {
  assert.equal(activityKind('registration', can([])).href, null);
  assert.equal(activityKind('certificate', can(['view_certificates'])).href, null);
});
