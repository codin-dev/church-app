import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { InventoryService } from '../services/InventoryService';
import { asyncHandler } from '../middleware/errorHandler';
import { Logger } from '../utils/logger';
import {
  CreateInventoryItemData,
  UpdateInventoryItemData,
  InventoryCategory,
  InventoryStatus,
  InventoryCondition,
} from '../repositories/InventoryRepository';

const logger = new Logger('InventoryController');

export class InventoryController {
  private inventoryService: InventoryService;

  constructor() {
    this.inventoryService = new InventoryService();
  }

  // GET /api/v1/inventory
  getAll = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const {
      page = '1',
      limit = '20',
      search = '',
      category,
      status,
      condition,
      sortField = 'created_at',
      sortDirection = 'desc',
    } = req.query;

    const result = await this.inventoryService.getAll({
      page: parseInt(page as string, 10),
      limit: parseInt(limit as string, 10),
      search: search as string,
      category: category as InventoryCategory,
      status: status as InventoryStatus,
      condition: condition as InventoryCondition,
      sortField: sortField as string,
      sortDirection: sortDirection as 'asc' | 'desc',
    });

    res.json({ success: true, data: result });
  });

  // GET /api/v1/inventory/stats
  getStats = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const stats = await this.inventoryService.getStats();
    res.json({ success: true, data: stats });
  });

  // GET /api/v1/inventory/export
  exportAll = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const items = await this.inventoryService.exportAll();

    // Convert to CSV format
    const headers = [
      'Număr Inventar',
      'Nume',
      'Categorie',
      'Preț Achiziție',
      'Valoare Estimată',
      'Data Achiziție',
      'Condiție',
      'Status',
      'Locație',
      'Descriere',
      'Note',
    ];

    const rows = items.map(item => [
      item.inventory_number,
      item.name,
      this.inventoryService.getCategoryLabel(item.category),
      item.purchase_price || '',
      item.estimated_value || '',
      item.purchase_date ? new Date(item.purchase_date).toLocaleDateString('ro-RO') : '',
      this.inventoryService.getConditionLabel(item.condition),
      this.inventoryService.getStatusLabel(item.status),
      item.location || '',
      item.description || '',
      item.notes || '',
    ]);

    const csv = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="inventar.csv"');
    res.send('\uFEFF' + csv); // Add BOM for Excel UTF-8 support
  });

  // GET /api/v1/inventory/:id
  getById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const item = await this.inventoryService.getById(parseInt(id, 10));

    res.json({ success: true, data: item });
  });

  // GET /api/v1/inventory/:id/history
  getStatusHistory = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const history = await this.inventoryService.getStatusHistory(parseInt(id, 10));

    res.json({ success: true, data: history });
  });

  // POST /api/v1/inventory
  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data: CreateInventoryItemData = {
      ...req.body,
      created_by: req.user!.id,
    };

    const item = await this.inventoryService.create(data, req.user!.id);

    logger.info('Inventory item created via API', {
      id: item.id,
      userId: req.user!.id,
    });

    res.status(201).json({ success: true, data: item });
  });

  // PUT /api/v1/inventory/:id
  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const data: UpdateInventoryItemData = req.body;

    const item = await this.inventoryService.update(
      parseInt(id, 10),
      data,
      req.user!.id
    );

    logger.info('Inventory item updated via API', {
      id: item.id,
      userId: req.user!.id,
    });

    res.json({ success: true, data: item });
  });

  // DELETE /api/v1/inventory/:id
  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;

    await this.inventoryService.delete(parseInt(id, 10), req.user!.id);

    logger.info('Inventory item deleted via API', {
      id,
      userId: req.user!.id,
    });

    res.json({ success: true, message: 'Articol șters cu succes' });
  });
}
