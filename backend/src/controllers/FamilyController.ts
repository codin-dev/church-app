import { Response } from 'express';
import { FamilyService } from '../services/FamilyService';
import { FamilySpouseNameService } from '../services/FamilySpouseNameService';
import { MemberRepository } from '../repositories/MemberRepository';
import { FamilyRelationshipRepository } from '../repositories/FamilyRelationshipRepository';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { NotFoundError } from '../utils/errors';
import { pool } from '../config/database';
import { hasPermission } from '../access/checks';
import { withAuditActor } from '../audit/actor';
import { familyRole } from '../utils/familyRole';

export class FamilyController {
  private familyService: FamilyService;
  private familySpouseNameService = new FamilySpouseNameService();
  private memberRepository: MemberRepository;
  private familyRelationshipRepository: FamilyRelationshipRepository;

  constructor() {
    this.familyService = new FamilyService();
    this.memberRepository = new MemberRepository();
    this.familyRelationshipRepository = new FamilyRelationshipRepository();
  }

  getMyFamily = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;

      // Get member by user_id
      const member = await this.memberRepository.findByUserId(userId);

      if (!member) {
        throw new NotFoundError('Nu sunteți asociat cu un membru');
      }

      // Get family ID from family_relationships table
      const familyId = await this.familyRelationshipRepository.getPrimaryFamilyIdByMember(member.id);

      if (!familyId) {
        throw new NotFoundError('Nu sunteți asociat cu o familie');
      }

      // The family and its members, without the internal columns of their member records
      const family = await this.familyService.getFamilyById(familyId);
      const members = await this.memberRepository.findFamilyForRelative(familyId);

      res.json({
        success: true,
        data: { family, members },
      });
    }
  );

  getAllFamilies = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const families = await this.familyService.getAllFamilies();

      res.json({
        success: true,
        data: families,
      });
    }
  );

  getFamilyById = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const family = await this.familyService.getFamilyById(parseInt(id));

      res.json({
        success: true,
        data: family,
      });
    }
  );

  createFamily = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { familyName } = req.body;
      const family = await this.familyService.createFamily(familyName, req.user!.id);

      res.status(201).json({
        success: true,
        message: 'Familie creată cu succes',
        data: family,
      });
    }
  );

  updateFamily = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { familyName } = req.body;

      const family = await this.familyService.updateFamily(
        parseInt(id),
        familyName,
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Familie actualizată cu succes',
        data: family,
      });
    }
  );

  deleteFamily = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      await this.familyService.deleteFamily(parseInt(id), req.user!.id);

      res.json({
        success: true,
        message: 'Familie ștearsă cu succes',
      });
    }
  );

  getFamilyWithMembers = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const result = await this.familyService.getFamilyWithMembers(
        parseInt(id)
      );

      res.json({
        success: true,
        data: result,
      });
    }
  );

  // New endpoints for family relationships management
  getAllFamiliesWithStats = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const families = await this.familyService.getAllFamiliesWithStats();

      res.json({
        success: true,
        data: families,
      });
    }
  );

  getFamilyWithRelationships = asyncHandler(
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const { id } = req.params;
      const familyId = parseInt(id, 10);

      if (isNaN(familyId)) {
        res.status(400).json({
          success: false,
          message: 'ID familie invalid',
        });
        return;
      }

      // Check if user has permission to view all families or if they're viewing their own family
      const hasViewPermission = hasPermission(req.user!, 'view_members');

      if (!hasViewPermission) {
        // Regular member - check if this is their family
        const userMemberResult = await this.memberRepository.findByUserId(req.user!.id);

        if (!userMemberResult) {
          res.status(403).json({
            success: false,
            message: 'Nu aveți permisiunea să vizualizați această familie',
          });
          return;
        }

        // Check if member belongs to this family (using family_relationships table)
        const memberFamilyIds = await this.familyRelationshipRepository.getFamilyIdsByMember(userMemberResult.id);
        if (!memberFamilyIds.includes(familyId)) {
          res.status(403).json({
            success: false,
            message: 'Nu aveți permisiunea să vizualizați această familie',
          });
          return;
        }
      }

      const result = await this.familyService.getFamilyWithRelationships(familyId);

      res.json({
        success: true,
        data: result,
      });
    }
  );

  createFamilyWithRelationships = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { familyName, headOfHouseholdId, spouseId, childrenIds, spouseName } = req.body;

      const family = await this.familyService.createFamilyWithRelationships(
        familyName,
        headOfHouseholdId,
        spouseId,
        childrenIds,
        req.user!.id,
        spouseName
      );

      res.status(201).json({
        success: true,
        message: 'Familie creată cu succes',
        data: family,
      });
    }
  );

  updateHeadOfHousehold = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { headOfHouseholdId } = req.body;

      await this.familyService.updateHeadOfHousehold(
        parseInt(id),
        headOfHouseholdId,
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Capul familiei a fost actualizat cu succes',
      });
    }
  );

  updateNonMemberSpouseName = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      await this.familySpouseNameService.setNonMemberSpouseName(
        parseInt(req.params.id),
        req.body.spouseName,
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Numele soțului/soției a fost actualizat',
      });
    }
  );

  updateMarriageDate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { marriageDate } = req.body;

      await this.familyService.updateMarriageDate(
        parseInt(id),
        marriageDate || null,
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Data căsătoriei a fost actualizată cu succes',
      });
    }
  );

  addFamilyMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { memberId, relationshipType, relatedMemberId } = req.body;

      await this.familyService.addFamilyMember(
        parseInt(id),
        memberId,
        relationshipType,
        relatedMemberId,
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Membru adăugat în familie cu succes',
      });
    }
  );

  removeFamilyMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id, memberId } = req.params;

      await this.familyService.removeFamilyMember(
        parseInt(id),
        parseInt(memberId),
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Membru eliminat din familie cu succes',
      });
    }
  );

  /**
   * Get all families that a member belongs to
   * GET /api/v1/families/member/:memberId
   */
  getFamiliesByMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId } = req.params;
      const memberIdNum = parseInt(memberId, 10);

      if (isNaN(memberIdNum)) {
        res.status(400).json({
          success: false,
          message: 'ID membru invalid',
        });
        return;
      }

      // Get all family IDs for this member
      const familyIds = await this.familyRelationshipRepository.getFamilyIdsByMember(memberIdNum);

      if (familyIds.length === 0) {
        res.json({
          success: true,
          data: [],
        });
        return;
      }

      // Get full family details for each family
      const families = await Promise.all(
        familyIds.map(async (familyId) => {
          const family = await this.familyService.getFamilyById(familyId);
          const members = await this.familyService.getFamilyWithMembers(familyId);

          // Get member's role in this family
          const relationships = await this.familyRelationshipRepository.getRelationshipsByMember(memberIdNum);
          const role = family.head_of_household_id === memberIdNum
            ? 'head'
            : familyRole(memberIdNum, relationships.filter(r => r.family_id === familyId));

          return {
            id: family.id,
            family_name: family.family_name,
            member_count: members.members.length,
            relationship_type: role || 'unknown',
          };
        })
      );

      res.json({
        success: true,
        data: families,
      });
    }
  );

  /**
   * Add a new dependent (child) to a family with minimal required fields
   * POST /api/v1/families/:id/dependents
   */
  addDependent = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { first_name, last_name, birth_date, gender } = req.body;
      const familyId = parseInt(id, 10);
      const userId = req.user!.id;

      if (isNaN(familyId)) {
        res.status(400).json({
          success: false,
          message: 'ID familie invalid',
        });
        return;
      }

      // Get family details to find parents
      const family = await this.familyService.getFamilyById(familyId);

      if (!family) {
        throw new NotFoundError('Familia nu a fost găsită');
      }

      if (!family.head_of_household_id) {
        res.status(400).json({
          success: false,
          message: 'Familia trebuie să aibă un șef de familie',
        });
        return;
      }

      // Determine parent for address inheritance (father priority, then mother)
      let parentId = family.head_of_household_id;
      let spouseId: number | null = null;

      // Find spouse relationship in family_relationships
      const spouseRelQuery = await pool.query(
        `SELECT * FROM family_relationships
         WHERE family_id = $1
           AND relationship_type = 'spouse'
           AND related_member_id IS NOT NULL
           AND (member_id = $2 OR related_member_id = $2)
         LIMIT 1`,
        [familyId, family.head_of_household_id]
      );
      const spouseRelationship = spouseRelQuery.rows[0] || null;

      if (spouseRelationship) {
        // Get both members of the spouse relationship
        const member1 = await this.memberRepository.findById(spouseRelationship.member_id);
        const member2 = await this.memberRepository.findById(spouseRelationship.related_member_id);

        // Determine father (M) and mother (F)
        if (member1?.gender === 'M') {
          parentId = member1.id;
          spouseId = member2?.id || null;
        } else if (member2?.gender === 'M') {
          parentId = member2.id;
          spouseId = member1?.id || null;
        } else {
          // No male parent, use head of household
          spouseId = spouseRelationship.member_id === family.head_of_household_id
            ? spouseRelationship.related_member_id
            : spouseRelationship.member_id;
        }
      }

      // Create dependent member and its family links together, attributed to the user
      const dependent = await withAuditActor({ userId, source: 'family' }, async client => {
        const created = await this.memberRepository.createDependent({
          first_name,
          last_name,
          birth_date,
          gender,
          parentId,
          userId,
        }, client);

        // Link the child to each parent, both ways (parent → child, child → parent)
        await this.familyRelationshipRepository.addParentChildRelationship(familyId, parentId, created.id, client);
        if (spouseId) {
          await this.familyRelationshipRepository.addParentChildRelationship(familyId, spouseId, created.id, client);
        }

        return created;
      });

      res.status(201).json({
        success: true,
        message: 'Aparținător adăugat cu succes',
        data: dependent,
      });
    }
  );
}
