import { Response } from 'express';
import { BaptismRequestService } from '../services/BaptismRequestService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

export class BaptismRequestController {
  private baptismRequestService: BaptismRequestService;

  constructor() {
    this.baptismRequestService = new BaptismRequestService();
  }

  getAllBaptismRequests = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { status } = req.query;

      const requests = await this.baptismRequestService.getAllBaptismRequests(
        status as 'pending' | 'approved' | 'rejected' | 'completed' | undefined
      );

      res.json({
        success: true,
        data: requests,
      });
    }
  );

  getBaptismRequestById = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const request = await this.baptismRequestService.getBaptismRequestById(
        parseInt(id)
      );

      res.json({
        success: true,
        data: request,
      });
    }
  );

  createBaptismRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const requestData = req.body;

      // If user is authenticated, add created_by
      if (req.user) {
        requestData.created_by = req.user.id;
      }

      const request = await this.baptismRequestService.createBaptismRequest(
        requestData
      );

      res.status(201).json({
        success: true,
        message: 'Cererea de botez a fost trimisă cu succes. Veți fi contactat(ă) în curând de un reprezentant al conducerii bisericii pentru a programa cursurile de cateheză și a stabili data botezului.',
        data: request,
      });
    }
  );

  updateBaptismRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const requestData = req.body;
      const userId = req.user?.id;

      const request = await this.baptismRequestService.updateBaptismRequest(
        parseInt(id),
        requestData,
        userId
      );

      res.json({
        success: true,
        message: 'Cererea de botez a fost actualizată cu succes',
        data: request,
      });
    }
  );

  approveBaptismRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      const result = await this.baptismRequestService.approveBaptismRequest(
        parseInt(id),
        userId
      );

      res.json({
        success: true,
        message: 'Cererea de botez a fost aprobată cu succes',
        data: result,
      });
    }
  );

  rejectBaptismRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { reason } = req.body;
      const userId = req.user!.id;

      const request = await this.baptismRequestService.rejectBaptismRequest(
        parseInt(id),
        userId,
        reason
      );

      res.json({
        success: true,
        message: 'Cererea de botez a fost respinsă',
        data: request,
      });
    }
  );

  completeBaptismRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      const request = await this.baptismRequestService.completeBaptismRequest(
        parseInt(id),
        userId
      );

      res.json({
        success: true,
        message: 'Cererea de botez a fost marcată ca finalizată',
        data: request,
      });
    }
  );

  deleteBaptismRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      await this.baptismRequestService.deleteBaptismRequest(
        parseInt(id),
        userId
      );

      res.json({
        success: true,
        message: 'Cererea de botez a fost ștearsă cu succes',
      });
    }
  );

  downloadBaptismRequestPdf = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const request = await this.baptismRequestService.getBaptismRequestById(
        parseInt(id)
      );

      if (!request.pdf_path) {
        return res.status(404).json({
          success: false,
          message: 'PDF-ul nu a fost generat încă',
        });
      }

      return res.download(request.pdf_path, `cerere_botez_${request.first_name}_${request.last_name}.pdf`);
    }
  );
}
