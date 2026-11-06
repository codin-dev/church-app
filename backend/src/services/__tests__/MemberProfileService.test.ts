import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('../../config/database', () => ({
  pool: { query },
}));

import { MemberProfileService } from '../MemberProfileService';

describe('MemberProfileService certificate child suggestions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns active linked children under 19 for the current member', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ member_id: 12 }] })
      .mockResolvedValueOnce({ rows: [{ full_name: 'Maria Popescu', gender: 'F' }, { full_name: 'Andrei Popescu', gender: null }] });

    await expect(new MemberProfileService().getCertificateChildren(7, 12, false))
      .resolves.toEqual({ childNames: ['Maria Popescu', 'Andrei Popescu'], childGenders: { 'Maria Popescu': 'F' } });

    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining("child.member_status = 'active'"), [12]);
    const childQuery = query.mock.calls[1][0] as string;
    expect(childQuery).toContain("fr.member_id = requester.id AND fr.relationship_type = 'child'");
    expect(childQuery).toContain("fr.related_member_id = requester.id AND fr.relationship_type = 'parent'");
    expect(childQuery).toContain("child.birth_date > CURRENT_DATE - INTERVAL '19 years'");
    expect(childQuery).toContain('child.deleted = false');
  });

  it('does not let a member retrieve another member’s children', async () => {
    query.mockResolvedValueOnce({ rows: [{ member_id: 12 }] });

    await expect(new MemberProfileService().getCertificateChildren(7, 13, false))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('allows a member viewer to retrieve suggestions for a selected member', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ member_id: 12 }] })
      .mockResolvedValueOnce({ rows: [{ full_name: 'Luca Ionescu' }] });

    await expect(new MemberProfileService().getCertificateChildren(7, 13, true))
      .resolves.toEqual({ childNames: ['Luca Ionescu'], childGenders: {} });
  });
});
