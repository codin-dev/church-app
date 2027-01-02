import { Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { MemberService } from '../services/MemberService';
import { MemberStatusService } from '../services/MemberStatusService';
import { MemberSheetService } from '../services/MemberSheetService';
import { AuthService } from '../services/AuthService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { actorOf } from './servantActor';
import { parseTagIds } from '../utils/parseTagIds';

export class MemberController {
  private memberService: MemberService;
  private memberStatusService: MemberStatusService;
  private authService: AuthService;
  private memberSheetService = new MemberSheetService();

  constructor() {
    this.memberService = new MemberService();
    this.memberStatusService = new MemberStatusService();
    this.authService = new AuthService();
  }

  getMembers = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        search,
        familyId,
        isRegistered,
        gender,
        minAge,
        maxAge,
        maritalStatus,
        memberMethod,
        memberStatus,
        memberSinceFrom,
        memberSinceTo,
        page = '1',
        limit = '20',
        sortBy = 'full_name',
        sortOrder = 'ASC',
        includeRoles,
      } = req.body;

      const filters = {
        search: search as string,
        familyId: familyId ? parseInt(familyId as string) : undefined,
        isRegistered: isRegistered !== undefined ? isRegistered === 'true' : undefined,
        gender: gender as 'M' | 'F' | undefined,
        minAge: minAge ? parseInt(minAge as string) : undefined,
        maxAge: maxAge ? parseInt(maxAge as string) : undefined,
        maritalStatus: maritalStatus as string,
        memberMethod: memberMethod as 'B' | 'T' | undefined,
        memberStatus: memberStatus as 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual' | 'inactive' | 'all' | undefined,
        memberSinceFrom: memberSinceFrom as string,
        memberSinceTo: memberSinceTo as string,
        tagIds: parseTagIds(req.body.tags),
      };

      const result = await this.memberService.getMembers(
        filters,
        parseInt(page as string),
        parseInt(limit as string),
        sortBy as string,
        sortOrder as 'ASC' | 'DESC',
        includeRoles === 'true'
      );

      res.json({
        success: true,
        data: result,
      });
    }
  );

  getMemberById = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const member = await this.memberService.getMemberById(parseInt(id));

      res.json({
        success: true,
        data: member,
      });
    }
  );

  downloadSheetPdf = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { filePath, fileName } = await this.memberSheetService.generateSheetPdf(
        parseInt(req.params.id)
      );

      res.download(filePath, fileName, () => {
        void fs.rm(path.dirname(filePath), { recursive: true, force: true });
      });
    }
  );

  createMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const memberData = req.body;
      const userId = req.user!.id;

      const member = await this.memberService.createMember(memberData, userId);

      res.status(201).json({
        success: true,
        message: 'Membru creat cu succes',
        data: member,
      });
    }
  );

  updateMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const memberData = req.body;
      const userId = req.user!.id;

      const member = await this.memberService.updateMember(
        parseInt(id),
        memberData,
        userId,
        actorOf(req)
      );

      res.json({
        success: true,
        message: 'Membru actualizat cu succes',
        data: member,
      });
    }
  );

  deleteMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      await this.memberService.deleteMember(parseInt(id), req.user!.id);

      res.json({
        success: true,
        message: 'Membru șters cu succes',
      });
    }
  );

  getFamilyMembers = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { familyId } = req.params;

      const members = await this.memberService.getFamilyMembers(
        parseInt(familyId)
      );

      res.json({
        success: true,
        data: members,
      });
    }
  );

  createAccount = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const member = await this.memberService.getMemberById(parseInt(id));

      if (!member.email) {
        res.status(400).json({
          success: false,
          message: 'Membrul nu are email configurat',
        });
        return;
      }

      const credentials = await this.authService.createAccountForMember(
        member.id,
        member.email,
        actorOf(req)
      );

      res.json({
        success: true,
        message: 'Cont creat cu succes',
        data: credentials,
      });
    }
  );

  promoteMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { memberSince, memberMethod, baptismDate } = req.body;
      const userId = req.user!.id;

      const member = await this.memberService.promoteMember(
        parseInt(id),
        userId,
        memberSince,
        memberMethod,
        baptismDate
      );

      res.json({
        success: true,
        message: 'Membru promovat cu succes',
        data: member,
      });
    }
  );

  /**
   * Update member status (move to former members with new system)
   * POST /api/v1/members/:id/status
   */
  updateMemberStatus = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { status, reason, transferToChurch, notes, effectiveDate, familyMemberIds } = req.body;
      const member = await this.memberStatusService.updateMemberStatus(
        parseInt(req.params.id),
        { status, reason, transferToChurch, notes, effectiveDate, familyMemberIds: familyMemberIds?.map(Number) },
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Status membru actualizat cu succes',
        data: member,
      });
    }
  );

  /** What a status change would do to the member's accounts and family, before it is confirmed */
  getStatusImpact = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const data = await this.memberStatusService.getImpact(parseInt(req.params.id), String(req.query.status), req.user!.id);
      res.json({ success: true, data });
    }
  );

  getStatusHistory = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const data = await this.memberStatusService.getHistory(parseInt(req.params.id));
      res.json({ success: true, data });
    }
  );
}
