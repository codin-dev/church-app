import { Response } from 'express';
import { CommitteeService } from '../services/CommitteeService';
import { AuthenticatedRequest } from '../types';

export class CommitteeController {
  private committeeService: CommitteeService;

  constructor() {
    this.committeeService = new CommitteeService();
  }

  async getAllCommittees(req: AuthenticatedRequest, res: Response) {
    try {
      const { status } = req.query;

      const filters: any = {};
      if (status) {
        filters.status = status;
      }

      const committees = await this.committeeService.getAllCommittees(filters);
      res.json({ success: true, data: committees });
    } catch (error: any) {
      console.error('Error fetching committees:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async getActiveCommittee(_req: AuthenticatedRequest, res: Response) {
    try {
      const committee = await this.committeeService.getActiveCommittee();
      if (!committee) {
        return res.status(404).json({ success: false, error: 'Nu există un comitet activ' });
      }
      return res.json({ success: true, data: committee });
    } catch (error: any) {
      console.error('Error fetching active committee:', error);
      return res.status(500).json({ success: false, error: error.message });
    }
  }

  async getCommitteeById(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id);
      const committee = await this.committeeService.getCommitteeById(id);

      if (!committee) {
        return res.status(404).json({ success: false, error: 'Comitetul nu a fost găsit' });
      }

      return res.json({ success: true, data: committee });
    } catch (error: any) {
      console.error('Error fetching committee:', error);
      return res.status(500).json({ success: false, error: error.message });
    }
  }

  async createCommittee(req: AuthenticatedRequest, res: Response) {
    try {
      const userId = req.user!.id;
      const committee = await this.committeeService.createCommittee(req.body, userId);
      res.status(201).json({ success: true, data: committee });
    } catch (error: any) {
      console.error('Error creating committee:', error);
      res.status(400).json({ success: false, error: error.message });
    }
  }

  async updateCommittee(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id);
      const userId = req.user!.id;
      const committee = await this.committeeService.updateCommittee(id, req.body, userId);
      res.json({ success: true, data: committee });
    } catch (error: any) {
      console.error('Error updating committee:', error);
      res.status(400).json({ success: false, error: error.message });
    }
  }

  async deleteCommittee(req: AuthenticatedRequest, res: Response) {
    try {
      const id = parseInt(req.params.id);
      await this.committeeService.deleteCommittee(id);
      res.json({ success: true, message: 'Comitetul a fost șters' });
    } catch (error: any) {
      console.error('Error deleting committee:', error);
      res.status(400).json({ success: false, error: error.message });
    }
  }

  async createNewVersion(req: AuthenticatedRequest, res: Response) {
    try {
      const parentId = parseInt(req.params.id);
      const userId = req.user!.id;
      const committee = await this.committeeService.createNewVersion(parentId, req.body, userId);
      res.status(201).json({ success: true, data: committee });
    } catch (error: any) {
      console.error('Error creating committee version:', error);
      res.status(400).json({ success: false, error: error.message });
    }
  }

  async addMember(req: AuthenticatedRequest, res: Response) {
    try {
      const committeeId = parseInt(req.params.id);
      const { member_id, role } = req.body;
      const userId = req.user!.id;

      if (!member_id || !role) {
        return res.status(400).json({
          success: false,
          error: 'member_id și role sunt obligatorii',
        });
      }

      const member = await this.committeeService.addMember(committeeId, member_id, role, userId);
      return res.status(201).json({ success: true, data: member });
    } catch (error: any) {
      console.error('Error adding committee member:', error);
      return res.status(400).json({ success: false, error: error.message });
    }
  }

  async removeMember(req: AuthenticatedRequest, res: Response) {
    try {
      const committeeId = parseInt(req.params.id);
      const memberId = parseInt(req.params.memberId);
      const userId = req.user!.id;

      await this.committeeService.removeMember(committeeId, memberId, userId);
      res.json({ success: true, message: 'Membrul a fost șters din comitet' });
    } catch (error: any) {
      console.error('Error removing committee member:', error);
      res.status(400).json({ success: false, error: error.message });
    }
  }

  async updateMemberRole(req: AuthenticatedRequest, res: Response) {
    try {
      const committeeId = parseInt(req.params.id);
      const memberId = parseInt(req.params.memberId);
      const { role } = req.body;
      const userId = req.user!.id;

      if (!role) {
        return res.status(400).json({
          success: false,
          error: 'role este obligatoriu',
        });
      }

      const member = await this.committeeService.updateMemberRole(committeeId, memberId, role, userId);
      return res.json({ success: true, data: member });
    } catch (error: any) {
      console.error('Error updating member role:', error);
      return res.status(400).json({ success: false, error: error.message });
    }
  }

  async getCommitteeHistory(req: AuthenticatedRequest, res: Response) {
    try {
      const committeeId = parseInt(req.params.id);
      const history = await this.committeeService.getCommitteeHistory(committeeId);
      res.json({ success: true, data: history });
    } catch (error: any) {
      console.error('Error fetching committee history:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }

  async getMemberCommittees(req: AuthenticatedRequest, res: Response) {
    try {
      const memberId = parseInt(req.params.memberId);
      const committees = await this.committeeService.getMemberCommittees(memberId);
      res.json({ success: true, data: committees });
    } catch (error: any) {
      console.error('Error fetching member committees:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }
}
