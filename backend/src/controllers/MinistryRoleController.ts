import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { MinistryRoleRepository } from '../repositories/MinistryRoleRepository';

export class MinistryRoleController {
  private repository: MinistryRoleRepository;

  constructor() {
    this.repository = new MinistryRoleRepository();
  }

  /**
   * GET /api/v1/ministry-roles
   * List all ministry roles
   */
  getAll = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const roles = await this.repository.findAll();

      res.json({
        success: true,
        data: roles,
      });
    }
  );

  /**
   * GET /api/v1/ministry-roles/members/:memberId
   * Get roles for a specific member
   */
  getMemberRoles = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId } = req.params;
      const roles = await this.repository.findMemberRoles(parseInt(memberId));

      res.json({
        success: true,
        data: roles,
      });
    }
  );

  /**
   * PUT /api/v1/ministry-roles/members/:memberId
   * Set member's roles (replace all)
   */
  setMemberRoles = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId } = req.params;
      const { roleIds } = req.body;

      await this.repository.setMemberRoles(parseInt(memberId), roleIds, req.user!.id);

      res.json({
        success: true,
        message: 'Rolurile de slujire au fost actualizate',
      });
    }
  );

  /**
   * GET /api/v1/ministry-roles/:roleId/members
   * List members with a specific role
   */
  getMembersByRole = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { roleId } = req.params;
      const members = await this.repository.findMembersByRole(parseInt(roleId));

      res.json({
        success: true,
        data: members,
      });
    }
  );
}
