import { DocumentRepository, CreateDocumentData } from '../repositories/DocumentRepository';
import { MemberRepository } from '../repositories/MemberRepository';
import { SettingsService } from './SettingsService';
import { getStorageService } from './storage';
import { Document, DocumentCategory } from '../types';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { config } from '../config/env';
import { pool } from '../config/database';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';

const logger = new Logger('DocumentService');

// Allowed MIME types
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/msword', // .doc
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
];

const MIME_TO_EXTENSION: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

export class DocumentService {
  private documentRepository: DocumentRepository;
  private memberRepository: MemberRepository;
  private settingsService: SettingsService;
  private storageService = getStorageService();

  constructor() {
    this.documentRepository = new DocumentRepository();
    this.memberRepository = new MemberRepository();
    this.settingsService = new SettingsService();
  }

  async uploadDocument(
    memberId: number,
    file: Express.Multer.File,
    category: DocumentCategory,
    description: string | undefined,
    uploadedBy: number
  ): Promise<Document> {
    // Validate member exists
    const member = await this.memberRepository.findById(memberId);
    if (!member) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    // Validate file type
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new ValidationError(
        `Tip fișier neacceptat. Tipuri permise: PDF, JPG, PNG, DOC, DOCX`
      );
    }

    // Validate file size
    const maxSizeSetting = await this.settingsService.getSetting('max_document_size');
    const maxSize = parseInt(maxSizeSetting || '10485760'); // 10MB default

    if (file.size > maxSize) {
      const maxSizeMB = (maxSize / 1024 / 1024).toFixed(2);
      throw new ValidationError(
        `Fișierul este prea mare. Mărimea maximă permisă: ${maxSizeMB}MB`
      );
    }

    // Generate unique filename
    const extension = MIME_TO_EXTENSION[file.mimetype] || path.extname(file.originalname);
    const uniqueId = crypto.randomBytes(16).toString('hex');
    const sanitizedOriginalName = this.sanitizeFilename(file.originalname);
    const fileName = `${Date.now()}_${uniqueId}${extension}`;

    // Upload to storage
    const folder = `documents/${memberId}`;
    const filePath = await this.storageService.upload(file.buffer, {
      folder,
      filename: fileName,
      mimetype: file.mimetype,
    });

    // Save to database
    const documentData: CreateDocumentData = {
      member_id: memberId,
      file_name: fileName,
      original_name: sanitizedOriginalName,
      file_path: filePath,
      file_size: file.size,
      file_type: file.mimetype,
      category,
      description,
      uploaded_by: uploadedBy,
    };

    const document = await this.documentRepository.create(documentData);

    logger.info('Document uploaded', {
      documentId: document.id,
      memberId,
      category,
      size: file.size,
    });

    return document;
  }

  async getDocument(id: number): Promise<Document> {
    const document = await this.documentRepository.findById(id);

    if (!document) {
      throw new NotFoundError('Documentul nu a fost găsit');
    }

    return document;
  }

  async getMemberDocuments(memberId: number): Promise<Document[]> {
    return this.documentRepository.findByMemberId(memberId);
  }

  async getMemberDocumentsByCategory(
    memberId: number,
    category: DocumentCategory
  ): Promise<Document[]> {
    return this.documentRepository.findByMemberIdAndCategory(memberId, category);
  }

  async getAllDocuments(): Promise<Document[]> {
    return this.documentRepository.findAll();
  }

  async deleteDocument(id: number): Promise<void> {
    const document = await this.documentRepository.findById(id);

    if (!document) {
      throw new NotFoundError('Documentul nu a fost găsit');
    }

    // Delete from storage
    try {
      await this.storageService.delete(document.file_path);
    } catch (error) {
      logger.error('Failed to delete file from storage', error as Error);
      // Continue anyway to remove from database
    }

    // Delete from database
    await this.documentRepository.delete(id);

    logger.info('Document deleted', { documentId: id, memberId: document.member_id });
  }

  async updateDescription(id: number, description: string): Promise<Document> {
    const document = await this.documentRepository.findById(id);

    if (!document) {
      throw new NotFoundError('Documentul nu a fost găsit');
    }

    return this.documentRepository.updateDescription(id, description);
  }

  async getDocumentUrl(document: Document): Promise<string> {
    // Return secure download endpoint instead of direct file URL
    return `${config.server.apiPrefix}/documents/${document.id}/download`;
  }

  async isDocumentOwner(memberId: number, userId: number): Promise<boolean> {
    // Check if user's member_id matches the document's member_id
    const { rows } = await pool.query(
      'SELECT member_id FROM users WHERE id = $1',
      [userId]
    );

    if (!rows[0] || !rows[0].member_id) {
      return false;
    }

    return rows[0].member_id === memberId;
  }

  async streamDocument(document: Document): Promise<fs.ReadStream> {
    // Get absolute path to the file
    const filePath = await this.storageService.getFilePath(document.file_path);

    // Check if file exists
    if (!fs.existsSync(filePath)) {
      throw new NotFoundError('Fișierul nu a fost găsit pe server');
    }

    // Create read stream
    return fs.createReadStream(filePath);
  }

  private sanitizeFilename(filename: string): string {
    // Remove any path components
    const basename = path.basename(filename);

    // Remove dangerous characters but keep extension
    return basename.replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  async getMemberDocumentStats(memberId: number): Promise<{
    count: number;
    totalSize: number;
  }> {
    const [count, totalSize] = await Promise.all([
      this.documentRepository.countByMemberId(memberId),
      this.documentRepository.getTotalSizeByMemberId(memberId),
    ]);

    return { count, totalSize };
  }
}
