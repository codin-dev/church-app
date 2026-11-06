import {
  InventoryRepository,
  InventoryItem,
  CreateInventoryItemData,
  UpdateInventoryItemData,
  InventoryStatusHistory,
  InventoryStats,
  InventoryCategory,
  InventoryStatus,
  InventoryCondition,
} from '../repositories/InventoryRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';

const logger = new Logger('InventoryService');

export class InventoryService {
  private inventoryRepository: InventoryRepository;

  constructor() {
    this.inventoryRepository = new InventoryRepository();
  }

  async getAll(params: {
    page?: number;
    limit?: number;
    search?: string;
    category?: InventoryCategory;
    status?: InventoryStatus;
    condition?: InventoryCondition;
    sortField?: string;
    sortDirection?: 'asc' | 'desc';
  }): Promise<{ items: InventoryItem[]; total: number; page: number; limit: number }> {
    const { page = 1, limit = 20 } = params;

    const result = await this.inventoryRepository.findAll(params);

    return {
      ...result,
      page,
      limit,
    };
  }

  async getById(id: number): Promise<InventoryItem> {
    const item = await this.inventoryRepository.findById(id);

    if (!item) {
      throw new NotFoundError('Articolul de inventar nu a fost găsit');
    }

    return item;
  }

  async create(data: CreateInventoryItemData, userId: number): Promise<InventoryItem> {
    // Validate required fields
    if (!data.name || data.name.trim().length === 0) {
      throw new ValidationError('Numele articolului este obligatoriu');
    }

    if (!data.category) {
      throw new ValidationError('Categoria este obligatorie');
    }

    // Validate inventory number if provided (must be unique)
    if (data.inventory_number) {
      const existing = await this.inventoryRepository.findByInventoryNumber(
        data.inventory_number
      );
      if (existing) {
        throw new ValidationError(
          `Numărul de inventar ${data.inventory_number} este deja utilizat`
        );
      }
    }

    // Validate financial values
    if (data.purchase_price && data.purchase_price < 0) {
      throw new ValidationError('Prețul de achiziție nu poate fi negativ');
    }

    if (data.estimated_value && data.estimated_value < 0) {
      throw new ValidationError('Valoarea estimată nu poate fi negativă');
    }

    const item = await this.inventoryRepository.create({
      ...data,
      created_by: userId,
    });

    logger.info('Inventory item created', {
      id: item.id,
      name: item.name,
      userId,
    });

    return item;
  }

  async update(
    id: number,
    data: UpdateInventoryItemData,
    userId: number
  ): Promise<InventoryItem> {
    const existingItem = await this.inventoryRepository.findById(id);

    if (!existingItem) {
      throw new NotFoundError('Articolul de inventar nu a fost găsit');
    }

    // Validate fields if provided
    if (data.name !== undefined && data.name.trim().length === 0) {
      throw new ValidationError('Numele articolului este obligatoriu');
    }

    if (data.purchase_price !== undefined && data.purchase_price < 0) {
      throw new ValidationError('Prețul de achiziție nu poate fi negativ');
    }

    if (data.estimated_value !== undefined && data.estimated_value < 0) {
      throw new ValidationError('Valoarea estimată nu poate fi negativă');
    }

    const updatedItem = await this.inventoryRepository.update(id, {
      ...data,
      updated_by: userId,
    });

    logger.info('Inventory item updated', {
      id,
      userId,
    });

    return updatedItem;
  }

  async delete(id: number, userId: number): Promise<void> {
    const item = await this.inventoryRepository.findById(id);

    if (!item) {
      throw new NotFoundError('Articolul de inventar nu a fost găsit');
    }

    await this.inventoryRepository.delete(id, userId);

    logger.info('Inventory item deleted', {
      id,
      userId,
    });
  }

  async getStatusHistory(id: number): Promise<InventoryStatusHistory[]> {
    const item = await this.inventoryRepository.findById(id);

    if (!item) {
      throw new NotFoundError('Articolul de inventar nu a fost găsit');
    }

    return this.inventoryRepository.getStatusHistory(id);
  }

  async getStats(): Promise<InventoryStats> {
    return this.inventoryRepository.getStats();
  }

  async exportAll(): Promise<InventoryItem[]> {
    return this.inventoryRepository.exportAll();
  }

  // Helper method to get label for category
  getCategoryLabel(category: InventoryCategory): string {
    const labels: Record<InventoryCategory, string> = {
      furniture: 'Mobilier',
      electronics: 'Electronică',
      musical_instruments: 'Instrumente muzicale',
      kitchen: 'Bucătărie',
      office: 'Birou',
      sound_light: 'Sonorizare/Lumini',
      decoration: 'Decorațiuni',
      books: 'Cărți',
      other: 'Altele',
    };
    return labels[category] || category;
  }

  // Helper method to get label for status
  getStatusLabel(status: InventoryStatus): string {
    const labels: Record<InventoryStatus, string> = {
      active: 'În uz / Activ',
      stored: 'Depozitat',
      defective: 'Defect / Necesită reparație',
      sold: 'Vândut',
      donated: 'Donat',
      lost: 'Pierdut/Furat',
      written_off: 'Radiat din inventar',
    };
    return labels[status] || status;
  }

  // Helper method to get label for condition
  getConditionLabel(condition: InventoryCondition): string {
    const labels: Record<InventoryCondition, string> = {
      new: 'Nou',
      good: 'Bun',
      fair: 'Uzat',
      poor: 'Slab',
      broken: 'Stricat',
    };
    return labels[condition] || condition;
  }
}
