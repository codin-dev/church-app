import { Router } from 'express';
import multer from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import { ImportController } from '../controllers/ImportController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const importController = new ImportController();

// Ensure uploads/imports directory exists
const uploadsDir = path.join(process.cwd(), 'uploads', 'imports');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for CSV file uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'import-' + uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.csv') {
      return cb(new Error('Doar fișiere CSV sunt permise'));
    }
    cb(null, true);
  },
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max
  },
});

router.post(
  '/members/preview',
  authenticate,
  authorize('manage_members'),
  upload.single('file'),
  importController.previewImport
);

router.post(
  '/members/execute',
  authenticate,
  authorize('manage_members'),
  upload.single('file'),
  importController.executeImport
);

export default router;
