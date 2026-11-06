import { param, query } from 'express-validator';

export const historyValidators = [
  param('id').isInt({ min: 1 }).withMessage('ID invalid'),
  query('before').optional().isInt({ min: 1 }).withMessage('Cursor invalid'),
];
