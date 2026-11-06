import { beforeEach, describe, expect, it, vi } from 'vitest';

const { listServants, canManageLeaders } = vi.hoisted(() => ({ listServants: vi.fn(), canManageLeaders: vi.fn() }));
vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));
vi.mock('../../services/ServantPositionService', () => ({ ServantPositionService: class { listServants = listServants; } }));
vi.mock('../../services/ServantTypeService', () => ({ ServantTypeService: class { canManageLeaders = canManageLeaders; } }));

import { ChurchServantsController } from '../ChurchServantsController';

const run = async () => {
  const json = vi.fn();
  const req = { user: { id: 7, roles: ['member'] } };
  await new ChurchServantsController().getAllServants(req as never, { json } as never, vi.fn());
  return json;
};

describe('GET /church-servants', () => {
  beforeEach(() => { listServants.mockReset().mockResolvedValue([]); canManageLeaders.mockReset(); });

  it('asks for the role flags when the user can manage leaders', async () => {
    canManageLeaders.mockResolvedValue(true);
    await run();
    expect(listServants).toHaveBeenCalledWith(true);
  });

  it('does not ask for the role flags for any other signed-in user', async () => {
    canManageLeaders.mockResolvedValue(false);
    await run();
    expect(listServants).toHaveBeenCalledWith(false);
  });
});
