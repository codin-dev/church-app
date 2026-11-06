import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { DiagnosticsService } from '../services/DiagnosticsService';

export class DiagnosticsController {
  private diagnosticsService: DiagnosticsService;

  constructor() {
    this.diagnosticsService = new DiagnosticsService();
  }

  /**
   * Get duplicate families based on shared spouse relationships
   * Finds families where spouses are heads of separate families
   */
  getDuplicateFamilies = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const duplicates = await this.diagnosticsService.findDuplicateFamilies();

      res.json({
        success: true,
        data: duplicates,
      });
    }
  );

  /**
   * Merge duplicate families
   * Keeps one family and transfers all members and relationships to it
   * Optionally changes the head of household
   */
  mergeFamilies = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { keepFamilyId, removeFamilyId, newHeadOfHouseholdId } = req.body;

      const result = await this.diagnosticsService.mergeFamilies(
        keepFamilyId,
        removeFamilyId,
        newHeadOfHouseholdId,
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Familiile au fost unite cu succes',
        data: result,
      });
    }
  );

  /**
   * Get duplicate members based on exact name and birth date match
   */
  getDuplicateMembers = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const duplicates = await this.diagnosticsService.findDuplicateMembers();

      res.json({
        success: true,
        data: duplicates,
      });
    }
  );

  /**
   * Merge duplicate members
   * Keeps one member and transfers all relationships to it
   */
  mergeMembers = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { keepMemberId, removeMemberId } = req.body;

      const result = await this.diagnosticsService.mergeMembers(
        keepMemberId,
        removeMemberId,
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Membrii au fost uniți cu succes',
        data: result,
      });
    }
  );

  /**
   * Get duplicate phone numbers
   */
  getDuplicatePhones = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const duplicates = await this.diagnosticsService.findDuplicatePhones();

      res.json({
        success: true,
        data: duplicates,
      });
    }
  );

  /**
   * Get duplicate emails
   */
  getDuplicateEmails = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const duplicates = await this.diagnosticsService.findDuplicateEmails();

      res.json({
        success: true,
        data: duplicates,
      });
    }
  );

  /**
   * Get families with no active members
   */
  getEmptyFamilies = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const emptyFamilies = await this.diagnosticsService.findEmptyFamilies();

      res.json({
        success: true,
        data: emptyFamilies,
      });
    }
  );

  /**
   * Delete a family with no active members
   */
  deleteFamily = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { familyId } = req.params;

      await this.diagnosticsService.deleteFamily(parseInt(familyId), req.user!.id);

      res.json({
        success: true,
        message: 'Familia a fost ștearsă cu succes',
      });
    }
  );

  /**
   * Get adult dependents (unregistered members over 18)
   * Returns list of dependents who are now adults and should be reviewed
   */
  getAdultDependents = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const adults = await this.diagnosticsService.findAdultDependents();

      res.json({
        success: true,
        data: adults,
      });
    }
  );

  /**
   * Mark adult dependents as inactive (bulk operation)
   * Updates member_status to 'manual' with reason
   */
  markDependentsInactive = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberIds } = req.body;
      const userId = req.user!.id;

      const result = await this.diagnosticsService.markDependentsInactive(memberIds, userId);

      res.json({
        success: true,
        message: `${result.updated} aparținători marcați ca inactivi`,
        data: result,
      });
    }
  );
}
