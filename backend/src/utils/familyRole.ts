/**
 * How family links are stored:
 *   (parent, 'child', child)  — the related member is the member's child
 *   (child, 'parent', parent) — the related member is the member's parent
 *   (a, 'spouse', b)          — spouses, both ways
 * A link with no related member (the import's basic membership row) names the member's own role.
 */
export interface StoredLink {
  member_id: number;
  relationship_type: 'spouse' | 'parent' | 'child';
  related_member_id: number | null;
  non_member_spouse_name?: string | null;
}

export type FamilyRole = 'spouse' | 'parent' | 'child';

/** The member's own role, read from the links that start at them. Spouse wins over parent, parent over child. */
export function familyRole(memberId: number, links: StoredLink[]): FamilyRole | null {
  const roles = new Set<FamilyRole>();
  for (const link of links) {
    if (link.member_id !== memberId) continue;
    if (link.relationship_type === 'spouse') roles.add('spouse');
    else if (link.related_member_id === null) roles.add(link.relationship_type);
    else roles.add(link.relationship_type === 'child' ? 'parent' : 'child');
  }
  return (['spouse', 'parent', 'child'] as const).find(role => roles.has(role)) ?? null;
}
