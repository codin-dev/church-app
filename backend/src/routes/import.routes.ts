import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import * as path from 'path';
import { ImportController } from '../controllers/ImportController';
import { authenticate, authorize } from '../middleware/auth';
import { AppError, ValidationError } from '../utils/errors';

const router = Router();
const importController = new ImportController();

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.csv') {
      return cb(new ValidationError('Doar fișiere CSV sunt permise'));
    }
    cb(null, true);
  },
  limits: {
    files: 1,
    fields: 1, // optional selectedRows
    fieldSize: 64 * 1024,
    fileSize: 10 * 1024 * 1024, // 10MB max
  },
}).single('file');

const receiveCsv: RequestHandler = (req, res, next) => {
  upload(req, res, error => {
    if (error instanceof multer.MulterError) {
      return next(error.code === 'LIMIT_FILE_SIZE'
        ? new AppError(413, 'Fișierul CSV depășește limita de 10 MB.')
        : new ValidationError('Cererea de import nu este validă.'));
    }
    next(error);
  });
};

router.post(
  '/members/preview',
  authenticate,
  authorize('manage_members'),
  receiveCsv,
  importController.previewImport
);

router.post(
  '/members/execute',
  authenticate,
  authorize('manage_members'),
  receiveCsv,
  importController.executeImport
);

export default router;
