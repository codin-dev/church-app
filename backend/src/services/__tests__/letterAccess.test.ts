import { describe, expect, it } from 'vitest';
import { canSeeLetter, canWriteLetter, confidentialAccess } from '../letterAccess';

describe('confidentialAccess', () => {
  it('gives pastors full access', () => {
    expect(confidentialAccess({ id: 1, roles: ['pastor'] })).toBe('full');
  });

  it('gives the admin and the secretary nothing', () => {
    expect(confidentialAccess({ id: 2, roles: ['admin'] })).toBe('none');
    expect(confidentialAccess({ id: 3, roles: ['secretary'] })).toBe('none');
  });
});

describe('canSeeLetter / canWriteLetter', () => {
  it('leaves ordinary letters to the usual permissions', () => {
    expect(canSeeLetter(false, 'none')).toBe(true);
    expect(canWriteLetter(false, 'none')).toBe(true);
  });

  it('keeps a confidential letter to the pastors on the Scrisori page', () => {
    expect(canSeeLetter(true, 'none')).toBe(false);
    expect(canWriteLetter(true, 'none')).toBe(false);
    expect(canWriteLetter(true, 'full')).toBe(true);
  });
});
