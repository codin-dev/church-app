import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardStatHref, type DashboardStat } from './dashboardNavigation.ts';
import { DEFAULT_MEMBER_FILTERS, memberFiltersFromQuery } from './memberListFilters.ts';

const can = (...permissions: string[]) => (permission: string) => permissions.includes(permission);

test('member statistics open the exact groups behind their counts', () => {
  const cases = [
    ['registeredMembers', 'members', 'active'],
    ['relatives', 'relatives', 'active'],
    ['formerMembers', 'all', 'inactive'],
  ] as const;
  for (const [stat, type, status] of cases) {
    const href = dashboardStatHref(stat, can('view_members'))!;
    const url = new URL(href, 'https://example.com');
    assert.equal(url.pathname, '/dashboard/members');
    assert.deepEqual(memberFiltersFromQuery(url.searchParams), { ...DEFAULT_MEMBER_FILTERS, type, status });
    assert.equal(dashboardStatHref(stat, can('view_dashboard')), undefined);
  }
});

test('unknown member filter values fall back to the usual active member list', () => {
  assert.deepEqual(memberFiltersFromQuery(new URLSearchParams('type=unknown&status=unknown')), DEFAULT_MEMBER_FILTERS);
  assert.deepEqual(memberFiltersFromQuery(new URLSearchParams()), DEFAULT_MEMBER_FILTERS);
});

test('request statistics open pending queues across all years only with the appropriate rights', () => {
  assert.equal(dashboardStatHref('pendingRegistrations', can('view_registrations')), '/dashboard/registrations?status=pending&year=all');
  for (const permission of ['approve_certificates', 'issue_certificates']) {
    assert.equal(dashboardStatHref('pendingCertificates', can(permission)), '/dashboard/requests?status=pending&year=all');
  }
  assert.equal(dashboardStatHref('pendingCertificates', can('view_certificates')), undefined);
  assert.equal(dashboardStatHref('pendingAccountClaims', can('approve_account_claims')), '/dashboard/account-claims');
  const stats: DashboardStat[] = ['pendingRegistrations', 'pendingCertificates', 'pendingAccountClaims'];
  for (const stat of stats) assert.equal(dashboardStatHref(stat, can('view_dashboard')), undefined);
});
