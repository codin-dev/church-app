import { Router } from 'express';
import { InventoryController } from '../controllers/InventoryController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const inventoryController = new InventoryController();

// GET /api/v1/inventory/stats - Get inventory statistics
router.get(
  '/stats',
  authenticate,
  authorize('view_inventory'),
  inventoryController.getStats
);

// GET /api/v1/inventory/export - Export all inventory items to CSV
router.get(
  '/export',
  authenticate,
  authorize('view_inventory'),
  inventoryController.exportAll
);

// GET /api/v1/inventory - Get all inventory items (with filters)
router.get(
  '/',
  authenticate,
  authorize('view_inventory'),
  inventoryController.getAll
);

// GET /api/v1/inventory/:id - Get inventory item by ID
router.get(
  '/:id',
  authenticate,
  authorize('view_inventory'),
  inventoryController.getById
);

// GET /api/v1/inventory/:id/history - Get status history for an item
router.get(
  '/:id/history',
  authenticate,
  authorize('view_inventory'),
  inventoryController.getStatusHistory
);

// POST /api/v1/inventory - Create new inventory item
router.post(
  '/',
  authenticate,
  authorize('manage_inventory'),
  inventoryController.create
);

// PUT /api/v1/inventory/:id - Update inventory item
router.put(
  '/:id',
  authenticate,
  authorize('manage_inventory'),
  inventoryController.update
);

// DELETE /api/v1/inventory/:id - Delete inventory item (soft delete)
router.delete(
  '/:id',
  authenticate,
  authorize('manage_inventory'),
  inventoryController.delete
);

export default router;
