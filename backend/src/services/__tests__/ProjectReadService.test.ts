import { beforeEach, describe, expect, it, vi } from 'vitest';

const { projects, contributions, users } = vi.hoisted(() => ({
  projects: { findBySlug: vi.fn(), findById: vi.fn(), findAll: vi.fn(), listStages: vi.fn() },
  contributions: {
    projectTotals: vi.fn(), stageTotals: vi.fn(), monthlyCumulative: vi.fn(), forMember: vi.fn(), list: vi.fn(), listPublic: vi.fn(),
  },
  users: { findById: vi.fn() },
}));

vi.mock('../../repositories/ProjectRepository', () => ({ ProjectRepository: class { constructor() { return projects; } } }));
vi.mock('../../repositories/ProjectContributionRepository', () => ({ ProjectContributionRepository: class { constructor() { return contributions; } } }));
vi.mock('../../repositories/UserRepository', () => ({ UserRepository: class { constructor() { return users; } } }));

import { ProjectReadService } from '../ProjectReadService';

const project = (over: Record<string, unknown> = {}) => ({
  id: 1, title: 'Clădirea', slug: 'cladirea', description: 'd', visibility: 'public', status: 'active',
  contributionInfo: 'IBAN', createdBy: 7, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z',
  ...over,
});
const stage = (id: number, over: Record<string, unknown> = {}) => ({
  id, projectId: 1, position: id, title: `Etapa ${id}`, description: null, targetMode: 'fixed', targetAmount: 1000,
  autoThresholds: false, displayStyle: 'bar', brickValue: null, status: 'planned', isPublic: true, completedAt: null,
  createdAt: '', updatedAt: '', thresholds: [{ id: 1, stageId: id, amount: 500, label: 'Jumătate' }], ...over,
});

// AppError resets its prototype, so instanceof NotFoundError is unreliable: match status and message.
const NOT_FOUND = { statusCode: 404, message: 'Proiectul nu a fost găsit.' };
const service = () => new ProjectReadService();

beforeEach(() => {
  vi.resetAllMocks();
  projects.findBySlug.mockResolvedValue(project());
  projects.findById.mockResolvedValue(project());
  projects.listStages.mockResolvedValue([
    stage(1, { status: 'completed', position: 1 }),
    stage(2, { status: 'active', position: 2 }),
    stage(3, { status: 'active', position: 3 }),
    stage(4, { status: 'active', position: 0, isPublic: false }),
  ]);
  contributions.projectTotals.mockResolvedValue({ raised: 1700, count: 12, raisedThisMonth: 100 });
  contributions.stageTotals.mockResolvedValue(new Map([
    [1, { raised: 1000, count: 5, lastOn: '2026-01-10' }],
    [2, { raised: 700, count: 7, lastOn: '2026-02-10' }],
  ]));
  contributions.monthlyCumulative.mockResolvedValue([{ month: '2026-02', cumulative: 700 }]);
  contributions.list.mockResolvedValue({
    items: [{ id: 1, memberName: 'Popescu Ion', memberId: 3, internalNote: 'secret' }], total: 1,
  });
  users.findById.mockResolvedValue({ id: 5, member_id: null });
});

describe('ProjectReadService.publicBySlug', () => {
  it.each(['members', 'draft'])('responds 404 for a %s project', async (visibility) => {
    projects.findBySlug.mockResolvedValue(project({ visibility }));
    await expect(service().publicBySlug('x')).rejects.toMatchObject(NOT_FOUND);
  });

  it('responds 404 for archived and unknown projects', async () => {
    projects.findBySlug.mockResolvedValueOnce(project({ status: 'archived' }));
    await expect(service().publicBySlug('x')).rejects.toMatchObject(NOT_FOUND);
    projects.findBySlug.mockResolvedValueOnce(null);
    await expect(service().publicBySlug('x')).rejects.toMatchObject(NOT_FOUND);
  });

  it('omits hidden stages and picks the lowest-position active public stage', async () => {
    const dto = await service().publicBySlug('cladirea');
    expect(dto.stages.map(s => s.id)).toEqual([1, 2, 3]);
    expect(dto.currentStageId).toBe(2);
    expect(dto.stages[1].monthlyHistory).toEqual([{ month: '2026-02', cumulative: 700 }]);
    expect(dto.stages[1].progress).toMatchObject({ mode: 'fixed', raised: 700, pct: 70, reached: false });
  });

  it('has a null currentStageId when no public stage is active', async () => {
    projects.listStages.mockResolvedValue([stage(1, { status: 'completed' }), stage(4, { status: 'active', isPublic: false })]);
    expect((await service().publicBySlug('x')).currentStageId).toBeNull();
  });

  it('exposes no private fields or names', async () => {
    const dto = await service().publicBySlug('cladirea');
    const json = JSON.stringify(dto);
    for (const key of ['memberId', 'memberName', 'internalNote', 'createdBy', 'isPublic', 'targetAmount', 'thresholds']) {
      expect(json).not.toContain(key);
    }
    expect(json).not.toContain('Popescu');
    for (const s of dto.stages) {
      expect(s).not.toHaveProperty('thresholds');
      expect(s).not.toHaveProperty('isPublic');
      expect(s).not.toHaveProperty('targetAmount');
    }
    expect(contributions.list).not.toHaveBeenCalled();
  });

  it('reflects exactly the totals the repository returns', async () => {
    contributions.projectTotals.mockResolvedValue({ raised: 1200, count: 9, raisedThisMonth: 0 });
    contributions.stageTotals.mockResolvedValue(new Map([[2, { raised: 200, count: 2, lastOn: '2026-02-01' }]]));
    const dto = await service().publicBySlug('cladirea');
    expect(dto.totalRaised).toBe(1200);
    expect(dto.contributionCount).toBe(9);
    expect(dto.stages.find(s => s.id === 2)).toMatchObject({ contributionCount: 2, progress: { raised: 200 } });
    expect(dto.stages.find(s => s.id === 1)).toMatchObject({ contributionCount: 0, progress: { raised: 0 } });
  });
});

describe('ProjectReadService updatedAt', () => {
  it('is the project time when nothing newer happened', async () => {
    expect((await service().publicBySlug('cladirea')).updatedAt).toBe('2026-02-01T00:00:00.000Z');
  });

  it('is the newest of the project, its stages and its live contributions', async () => {
    projects.listStages.mockResolvedValue([
      stage(1, { status: 'active', updatedAt: '2026-03-05T10:00:00.000Z' }),
      stage(2, { updatedAt: '2026-01-15T10:00:00.000Z' }),
    ]);
    contributions.projectTotals.mockResolvedValue({
      raised: 0, count: 0, raisedThisMonth: 0, lastCreatedAt: '2026-02-20T08:00:00.000Z',
    });
    expect((await service().publicBySlug('cladirea')).updatedAt).toBe('2026-03-05T10:00:00.000Z');

    contributions.projectTotals.mockResolvedValue({
      raised: 0, count: 0, raisedThisMonth: 0, lastCreatedAt: '2026-04-01T08:00:00.000Z',
    });
    expect((await service().publicBySlug('cladirea')).updatedAt).toBe('2026-04-01T08:00:00.000Z');
  });
});

describe('ProjectReadService.memberBySlug', () => {
  it('returns empty myContributions without calling forMember when the user has no member', async () => {
    const dto = await service().memberBySlug('cladirea', 5);
    expect(dto.myContributions).toEqual({ total: 0, items: [] });
    expect(contributions.forMember).not.toHaveBeenCalled();
  });

  it('filters by the member linked to the user and returns only date/amount/stage', async () => {
    users.findById.mockResolvedValue({ id: 5, member_id: 33 });
    contributions.forMember.mockResolvedValue({
      total: 150, items: [{ contributedOn: '2026-02-01', amount: 150, stageId: 2, memberId: 33 }],
    });
    const dto = await service().memberBySlug('cladirea', 5);
    expect(contributions.forMember).toHaveBeenCalledWith(1, 33);
    expect(dto.myContributions).toEqual({
      total: 150, items: [{ contributedOn: '2026-02-01', amount: 150, stageId: 2 }],
    });
  });

  it('allows members-only projects and rejects drafts', async () => {
    projects.findBySlug.mockResolvedValue(project({ visibility: 'members' }));
    expect((await service().memberBySlug('x', 5)).visibility).toBe('members');
    projects.findBySlug.mockResolvedValue(project({ visibility: 'draft' }));
    await expect(service().memberBySlug('x', 5)).rejects.toMatchObject(NOT_FOUND);
  });
});

describe('ProjectReadService admin and member lists', () => {
  it('adminDetail includes 5 recent contributions and admin stage fields', async () => {
    const dto = await service().adminDetail(1);
    expect(contributions.list).toHaveBeenCalledWith(1, { page: 1, limit: 5 });
    expect(dto.raisedThisMonth).toBe(100);
    expect(dto.stages[0]).toMatchObject({ isPublic: true, targetAmount: 1000, raised: 1000, thresholds: [{ amount: 500, label: 'Jumătate' }] });
    expect(dto.stages[0]).not.toHaveProperty('monthlyHistory');
  });

  it('adminDetail responds 404 for an unknown id', async () => {
    projects.findById.mockResolvedValue(null);
    await expect(service().adminDetail(9)).rejects.toMatchObject(NOT_FOUND);
  });

  it('memberList hides drafts and ignores hidden stages for currentStage', async () => {
    projects.findAll.mockResolvedValue([project({ id: 1 }), project({ id: 2, visibility: 'draft' })]);
    const list = await service().memberList();
    expect(list.map(p => p.id)).toEqual([1]);
    expect(list[0].currentStage).toMatchObject({ title: 'Etapa 2' });
  });

  it('adminList includes drafts', async () => {
    projects.findAll.mockResolvedValue([project({ id: 1 }), project({ id: 2, visibility: 'draft' })]);
    expect((await service().adminList()).map(p => p.id)).toEqual([1, 2]);
  });

  it('adminList leaves out archived projects unless asked for them', async () => {
    projects.findAll.mockResolvedValue([project({ id: 1 }), project({ id: 2, status: 'archived' })]);
    expect((await service().adminList()).map(p => p.id)).toEqual([1]);
    expect((await service().adminList(true)).map(p => p.id)).toEqual([1, 2]);
  });

  it('adminDetail responds 404 for an archived project unless the caller may see archived ones', async () => {
    projects.findById.mockResolvedValue(project({ status: 'archived' }));
    await expect(service().adminDetail(1)).rejects.toMatchObject(NOT_FOUND);
    expect((await service().adminDetail(1, true)).status).toBe('archived');
  });

  it('memberList hides archived projects', async () => {
    projects.findAll.mockResolvedValue([project({ id: 1 }), project({ id: 2, status: 'archived' })]);
    expect((await service().memberList()).map(p => p.id)).toEqual([1]);
  });

  it('memberBySlug responds 404 for an archived project', async () => {
    projects.findBySlug.mockResolvedValue(project({ status: 'archived' }));
    await expect(service().memberBySlug('cladirea', 7)).rejects.toMatchObject(NOT_FOUND);
  });
});

describe('ProjectReadService contributions list', () => {
  beforeEach(() => {
    contributions.listPublic.mockResolvedValue({ total: 3, items: [
      { contributedOn: '2026-02-10', kind: 'aggregate', method: 'cash', envelopeCount: 12, amount: 900, stageId: 2 },
      { contributedOn: '2026-02-09', kind: 'individual', method: 'card', envelopeCount: null, amount: 50, stageId: 4 },
      { contributedOn: '2026-02-08', kind: 'individual', method: null, envelopeCount: null, amount: 70, stageId: null },
    ] });
  });

  it('reports contributions of a hidden stage as the project in general', async () => {
    const page = await service().publicContributions('cladirea', { page: 1, limit: 20 });
    expect(page.items.map(i => i.stageId)).toEqual([2, null, null]);
    // A collection never carries a payment method, even if a row had one.
    expect(page.items.map(i => i.method)).toEqual([null, 'card', null]);
    expect(page.total).toBe(3);
  });

  it('does not filter on a hidden stage', async () => {
    expect(await service().publicContributions('cladirea', { stageId: 4, page: 1, limit: 20 })).toEqual({ items: [], total: 0 });
    expect(contributions.listPublic).not.toHaveBeenCalled();
  });

  it.each(['members', 'draft'])('public list responds 404 for a %s project', async (visibility) => {
    projects.findBySlug.mockResolvedValue(project({ visibility }));
    await expect(service().publicContributions('x', { page: 1, limit: 20 })).rejects.toMatchObject(NOT_FOUND);
  });

  it('member list opens a members-only project but not a draft', async () => {
    projects.findBySlug.mockResolvedValue(project({ visibility: 'members' }));
    expect((await service().memberContributions('x', { page: 1, limit: 20 })).total).toBe(3);
    projects.findBySlug.mockResolvedValue(project({ visibility: 'draft' }));
    await expect(service().memberContributions('x', { page: 1, limit: 20 })).rejects.toMatchObject(NOT_FOUND);
  });
});
