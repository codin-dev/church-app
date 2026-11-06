import { describe, expect, it } from 'vitest';
import { describeAuditEntry, displayNameFor, initialsFor, isPlaceholderEmail } from '../../access/format';

describe('displayNameFor', () => {
  it('falls back to the email without a member or display name', () => {
    expect(displayNameFor({ member_name: null, display_name: null, email: 'x@y.ro' })).toBe('x@y.ro');
  });

  it('prefers the member name over the display name', () => {
    expect(displayNameFor({ member_name: 'Ion Pop', display_name: 'Voluntar', email: 'x@y.ro' })).toBe('Ion Pop');
    expect(displayNameFor({ member_name: null, display_name: 'Voluntar Media', email: 'x@y.ro' })).toBe('Voluntar Media');
  });
});

describe('isPlaceholderEmail', () => {
  it('recognises SMS-claimed placeholder addresses', () => {
    expect(isPlaceholderEmail('+40712345678@temp.church.ro')).toBe(true);
    expect(isPlaceholderEmail('ion@gmail.com')).toBe(false);
  });
});

describe('initialsFor', () => {
  it('takes the first letter of the first two words', () => {
    expect(initialsFor('Andrei Mureșan')).toBe('AM');
    expect(initialsFor('x@y.ro')).toBe('X');
  });
});

describe('describeAuditEntry', () => {
  it('reads like a sentence', () => {
    expect(describeAuditEntry('role_assigned', { roleName: 'Media' }, 'Ion E.', 'Andrei M.'))
      .toBe('Ion E. i-a dat rolul Media');
  });

  it('describes automatic assignments without an actor', () => {
    expect(describeAuditEntry('role_assigned', { roleName: 'Pastor', automatic: true }, null, 'Ion P.'))
      .toBe('Rolul Pastor a fost dat automat');
  });

  it('describes a deactivation', () => {
    expect(describeAuditEntry('user_deactivated', {}, 'Ion E.', 'Ion P.')).toBe('Ion E. a dezactivat contul');
  });
});
