import { BaptismRequestRepository } from '../repositories/BaptismRequestRepository';
import { RegistryRepository } from '../repositories/RegistryRepository';
import { inTransaction } from '../access/transaction';
import { setAuditActor } from '../audit/actor';
import type { PoolClient } from 'pg';
import { SettingsService } from './SettingsService';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { pdfGenerator } from '../utils/pdfGenerator';
import { BaptismRequest } from '../types';
import { normalizePhoneNumber } from '../utils/phoneValidator';
import { EmailService } from './EmailService';
import { mayConfirmTo } from '../utils/confirmationEmailGate';
import { pushNotifications } from './pushNotifications';
import path from 'path';
import fs from 'fs/promises';

const logger = new Logger('BaptismRequestService');

export class BaptismRequestService {
  private baptismRequestRepository: BaptismRequestRepository;
  private registryRepository: RegistryRepository;
  private settingsService: SettingsService;
  private emailService: EmailService;

  constructor() {
    this.baptismRequestRepository = new BaptismRequestRepository();
    this.registryRepository = new RegistryRepository();
    this.settingsService = new SettingsService();
    this.emailService = new EmailService();
  }

  private allocateIncoming(client: PoolClient, request: BaptismRequest, userId: number) {
    return this.registryRepository.allocate(client, {
      direction: 'in',
      category: 'baptism_request',
      subject: `Cerere de botez · ${request.first_name} ${request.last_name}`,
      sourceType: 'baptism_request',
      sourceId: request.id,
      createdBy: userId,
    });
  }

  async getAllBaptismRequests(status?: 'pending' | 'approved' | 'rejected' | 'completed') {
    return this.baptismRequestRepository.findAll(status);
  }

  async getBaptismRequestById(id: number): Promise<BaptismRequest> {
    const request = await this.baptismRequestRepository.findById(id);

    if (!request) {
      throw new NotFoundError('Cererea de botez nu a fost găsită');
    }

    return request;
  }

  async createBaptismRequest(
    data: Partial<BaptismRequest>
  ): Promise<BaptismRequest> {
    this.validateBaptismRequestData(data);

    const phone = normalizePhoneNumber(data.phone);
    if (!phone) {
      throw new ValidationError('Număr de telefon invalid');
    }

    const email = data.email?.trim() || null;
    const request = await this.baptismRequestRepository.create({ ...data, phone, email });

    logger.info('Baptism request created', { requestId: request.id });
    pushNotifications.baptismRequested();
    if (email) {
      void mayConfirmTo('baptism', email, request.id)
        .then(may => (may ? this.emailService.sendBaptismRequestConfirmation(email, `${data.first_name} ${data.last_name}`) : undefined))
        .catch(() => logger.error('Baptism request confirmation email could not be sent'));
    }

    return request;
  }

  async updateBaptismRequest(
    id: number,
    data: Partial<BaptismRequest>,
    userId?: number
  ): Promise<BaptismRequest> {
    const existing = await this.baptismRequestRepository.findById(id);

    if (!existing) {
      throw new NotFoundError('Cererea de botez nu a fost găsită');
    }

    if (existing.status !== 'pending') {
      throw new ValidationError(
        'Doar cererile în așteptare pot fi modificate'
      );
    }

    this.validateBaptismRequestData(data);

    const phone = normalizePhoneNumber(data.phone);
    if (!phone) {
      throw new ValidationError('Număr de telefon invalid');
    }

    const updated = await this.baptismRequestRepository.update(id, { ...data, phone });

    logger.info('Baptism request updated', { requestId: id, userId });

    return updated;
  }

  async approveBaptismRequest(
    id: number,
    approvedBy: number
  ): Promise<{ request: BaptismRequest; pdfPath: string }> {
    const request = await this.baptismRequestRepository.findById(id);

    if (!request) {
      throw new NotFoundError('Cererea de botez nu a fost găsită');
    }

    if (request.status !== 'pending') {
      throw new ValidationError(
        'Doar cererile în așteptare pot fi aprobate'
      );
    }

    // Generate PDF
    const pdfPath = await this.generateBaptismRequestPDF(request);

    // Approve request and save PDF path
    const updatedRequest = await inTransaction(async client => {
      await setAuditActor(client, { userId: approvedBy });
      const row = await this.baptismRequestRepository.approve(id, pdfPath, client);
      if (!row) {
        throw new ValidationError('Cererea nu mai este în așteptare');
      }
      await this.allocateIncoming(client, row, approvedBy);
      return row;
    });

    logger.info('Baptism request approved', {
      requestId: id,
      approvedBy,
    });

    return {
      request: updatedRequest,
      pdfPath,
    };
  }

  async rejectBaptismRequest(
    id: number,
    approvedBy: number,
    reason: string
  ): Promise<BaptismRequest> {
    const request = await this.baptismRequestRepository.findById(id);

    if (!request) {
      throw new NotFoundError('Cererea de botez nu a fost găsită');
    }

    if (request.status !== 'pending') {
      throw new ValidationError(
        'Doar cererile în așteptare pot fi respinse'
      );
    }

    if (!reason || reason.trim().length === 0) {
      throw new ValidationError('Motivul respingerii este obligatoriu');
    }

    const updatedRequest = await inTransaction(async client => {
      await setAuditActor(client, { userId: approvedBy });
      const row = await this.baptismRequestRepository.reject(id, reason, client);
      if (!row) {
        throw new ValidationError('Cererea nu mai este în așteptare');
      }
      await this.allocateIncoming(client, row, approvedBy);
      return row;
    });

    logger.info('Baptism request rejected', {
      requestId: id,
      approvedBy,
      reason,
    });

    return updatedRequest;
  }

  async completeBaptismRequest(id: number, userId: number): Promise<BaptismRequest> {
    const request = await this.baptismRequestRepository.findById(id);

    if (!request) {
      throw new NotFoundError('Cererea de botez nu a fost găsită');
    }

    if (request.status !== 'approved') {
      throw new ValidationError(
        'Doar cererile aprobate pot fi marcate ca finalizate'
      );
    }

    const updatedRequest = await this.baptismRequestRepository.complete(id);

    logger.info('Baptism request completed', {
      requestId: id,
      completedBy: userId,
    });

    return updatedRequest;
  }

  async deleteBaptismRequest(id: number, userId: number): Promise<void> {
    const request = await this.baptismRequestRepository.findById(id);

    if (!request) {
      throw new NotFoundError('Cererea de botez nu a fost găsită');
    }

    // Delete associated PDF if exists
    if (request.pdf_path) {
      try {
        await fs.unlink(request.pdf_path);
      } catch (error) {
        logger.warn('Failed to delete PDF file', { pdfPath: request.pdf_path, error });
      }
    }

    await this.baptismRequestRepository.delete(id);

    logger.info('Baptism request deleted', { requestId: id, deletedBy: userId });
  }

  private async generateBaptismRequestPDF(
    request: BaptismRequest
  ): Promise<string> {
    const uploadsDir = path.join(process.cwd(), 'uploads', 'baptism-requests');
    await fs.mkdir(uploadsDir, { recursive: true });

    const fileName = `baptism_request_${request.id}_${Date.now()}.pdf`;
    const filePath = path.join(uploadsDir, fileName);

    // Get church name from settings
    const churchName = await this.settingsService.getSetting('church_name') || '';

    const pdfData = {
      churchName: churchName,
      firstName: request.first_name,
      lastName: request.last_name,
      birthDate: request.birth_date,
      birthPlace: request.birth_place,
      birthCounty: request.birth_county,
      residenceCity: request.residence_city,
      residenceAddress: request.residence_address,
      phone: request.phone,
      email: request.email || 'N/A',
      baptismDate: request.baptism_date ? request.baptism_date : 'va fi stabilită',
      requestDate: request.created_at,
      notes: request.notes,
    };

    await pdfGenerator.generateFromTemplate(
      'baptism_request',
      pdfData,
      filePath
    );

    return filePath;
  }

  private validateBaptismRequestData(data: Partial<BaptismRequest>): void {
    if (!data.first_name || data.first_name.trim().length === 0) {
      throw new ValidationError('Prenumele este obligatoriu');
    }

    if (!data.last_name || data.last_name.trim().length === 0) {
      throw new ValidationError('Numele de familie este obligatoriu');
    }

    if (!data.birth_date) {
      throw new ValidationError('Data nașterii este obligatorie');
    }

    if (!data.birth_place || data.birth_place.trim().length === 0) {
      throw new ValidationError('Localitatea nașterii este obligatorie');
    }

    if (!data.birth_county || data.birth_county.trim().length === 0) {
      throw new ValidationError('Județul nașterii este obligatoriu');
    }

    if (!data.residence_city || data.residence_city.trim().length === 0) {
      throw new ValidationError('Localitatea domiciliului este obligatorie');
    }

    if (!data.residence_address || data.residence_address.trim().length === 0) {
      throw new ValidationError('Adresa domiciliului este obligatorie');
    }

    if (!data.phone || data.phone.trim().length === 0) {
      throw new ValidationError('Numărul de telefon este obligatoriu');
    }

    if (data.email && data.email.trim().length > 0 && !this.isValidEmail(data.email)) {
      throw new ValidationError('Email invalid');
    }

    if (data.phone && !normalizePhoneNumber(data.phone)) {
      throw new ValidationError('Număr de telefon invalid');
    }
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

}
