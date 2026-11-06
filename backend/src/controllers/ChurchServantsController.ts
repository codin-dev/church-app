import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { MemberRepository } from '../repositories/MemberRepository';
import { DocumentSignatoriesService } from '../services/DocumentSignatoriesService';
import { isAdmin } from '../access/checks';
import { ServantPositionService } from '../services/ServantPositionService';
import { ServantTypeService } from '../services/ServantTypeService';
import { actorOf } from './servantActor';

export class ChurchServantsController {
  private memberRepository: MemberRepository;
  private signatoriesService = new DocumentSignatoriesService();
  private positions = new ServantPositionService();
  private types = new ServantTypeService();

  constructor() {
    this.memberRepository = new MemberRepository();
  }

  /**
   * Get all church servants (members with church_position set)
   * Includes contact info for public viewing
   */
  getAllServants = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      // The role flags and accounts go only to who may manage leaders
      const withRoleFlags = await this.types.canManageLeaders(actorOf(_req));
      const servants = await this.positions.listServants(withRoleFlags);

      res.json({
        success: true,
        data: servants,
      });
    }
  );

  /**
   * Update a member's church position (null removes the member from the servants list).
   * A leading position and the Pastor role of the member's account change together.
   */
  updateMemberPosition = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { church_position } = req.body;
      const { roleWithheldMessage } = await this.positions.setPosition(actorOf(req), parseInt(req.params.memberId), church_position || null);

      res.json({
        success: true,
        message: church_position
          ? 'Poziția în biserică a fost actualizată'
          : 'Membrul a fost eliminat din lista de slujitori',
        ...(roleWithheldMessage ? { roleWithheldMessage } : {}),
      });
    }
  );

  /** The main pastor and the secretary who sign the church's printed documents */
  getSignatories = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: await this.signatoriesService.getSignatories() });
    }
  );

  updateSignatories = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { seniorPastorId, secretaryId } = req.body;
      const data = await this.signatoriesService.updateSignatories(
        seniorPastorId ?? null,
        secretaryId ?? null,
        { id: req.user!.id, isAdmin: isAdmin(req.user!) }
      );
      res.json({ success: true, message: 'Semnatarii documentelor au fost salvați', data });
    }
  );

  /**
   * Get eligible members for church servant role
   * Active registered members; the type picked decides which of them it allows
   */
  getEligibleMembers = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const members = await this.memberRepository.findEligibleForServants();

      res.json({
        success: true,
        data: members,
      });
    }
  );
}
