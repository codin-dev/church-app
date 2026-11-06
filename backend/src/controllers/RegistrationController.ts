import { Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { RegistrationService } from '../services/RegistrationService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

export class RegistrationController {
  private registrationService: RegistrationService;

  constructor() {
    this.registrationService = new RegistrationService();
  }

  getAllRegistrations = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { status } = req.query;

      const registrations = await this.registrationService.getAllRegistrations(
        status as 'pending' | 'approved' | 'rejected' | undefined
      );

      res.json({
        success: true,
        data: registrations,
      });
    }
  );

  getRegistrationById = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const registration = await this.registrationService.getRegistrationById(
        parseInt(id)
      );

      res.json({
        success: true,
        data: registration,
      });
    }
  );

  downloadRegistrationPdf = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { filePath, fileName } = await this.registrationService.generateRequestPdf(
        parseInt(req.params.id)
      );

      res.download(filePath, fileName, () => {
        void fs.rm(path.dirname(filePath), { recursive: true, force: true });
      });
    }
  );

  createRegistration = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const registrationData = req.body;

      const registration = await this.registrationService.createRegistration(
        registrationData
      );

      res.status(201).json({
        success: true,
        message: 'Cerere de înregistrare trimisă cu succes',
        data: registration,
      });
    }
  );

  approveRegistration = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      const result = await this.registrationService.approveRegistration(
        parseInt(id),
        userId
      );

      res.json({
        success: true,
        message: 'Cerere aprobată și membru creat cu succes',
        data: result,
      });
    }
  );

  rejectRegistration = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { reason } = req.body;
      const userId = req.user!.id;

      const registration = await this.registrationService.rejectRegistration(
        parseInt(id),
        userId,
        reason
      );

      res.json({
        success: true,
        message: 'Cerere respinsă',
        data: registration,
      });
    }
  );
}
