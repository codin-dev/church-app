import { describe, expect, it } from 'vitest';
import { familyRole, StoredLink } from '../familyRole';

const link = (member_id: number, relationship_type: StoredLink['relationship_type'], related_member_id: number | null): StoredLink =>
  ({ member_id, relationship_type, related_member_id });

describe('familyRole', () => {
  it('reads a linked child or parent from the side of the member', () => {
    const links = [link(1, 'child', 3), link(3, 'parent', 1)];

    expect(familyRole(1, links)).toBe('parent');
    expect(familyRole(3, links)).toBe('child');
  });

  it('takes the import basic row, with no related member, as the member’s own role', () => {
    expect(familyRole(3, [link(3, 'child', null)])).toBe('child');
  });

  it('prefers spouse, then parent, and ignores links that only point at the member', () => {
    expect(familyRole(1, [link(1, 'child', 3), link(1, 'spouse', 2)])).toBe('spouse');
    expect(familyRole(2, [link(1, 'spouse', 2)])).toBeNull();
  });
});
