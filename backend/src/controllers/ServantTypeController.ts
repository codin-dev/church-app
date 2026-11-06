import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { SENIOR_PASTOR_ROLE } from '../access/seniorPastorRole';
import { LEADER_ROLE } from '../services/ServantLeadership';
import { actorOf } from './servantActor';
import { ServantTypeInput, ServantTypeService } from '../services/ServantTypeService';

/** Setări → Tipuri de slujitori: the positions a member can hold and what each allows. */
export class ServantTypeController {
  private service = new ServantTypeService();
  private roles = new AccessRoleRepository();

  list = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.list() });
  });

  /** What the pages may offer this user: giving, taking and defining leading positions */
  access = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const [role, seniorRole] = await Promise.all([this.roles.findByKey(LEADER_ROLE), this.roles.findByKey(SENIOR_PASTOR_ROLE)]);
    res.json({
      success: true,
      data: { canManageLeaders: await this.service.canManageLeaders(actorOf(req)), leaderRoleName: role?.displayName ?? null, seniorPastorRoleName: seniorRole?.displayName ?? null },
    });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.status(201).json({ success: true, data: await this.service.create(inputFrom(req.body), actorOf(req)) });
  });

  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.update(Number(req.params.id), inputFrom(req.body), actorOf(req)) });
  });

  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.delete(Number(req.params.id), actorOf(req));
    res.json({ success: true });
  });
}

function inputFrom(body: Record<string, unknown>): ServantTypeInput {
  return {
    name: String(body.name ?? ''),
    sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
    leadsChurch: body.leadsChurch === true,
    signsDocuments: body.signsDocuments === true,
    requiresMale: body.requiresMale === true,
  };
}
