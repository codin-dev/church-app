import { body, param, query } from 'express-validator';

const nonEmptyText = (message: string) => (value: unknown): true => {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(message);
  return true;
};

const INT_MAX = 2147483647;
const fourDigitYear = /^\d{4}$/;

export const listQuery = [
  query('year').optional().matches(fourDigitYear).withMessage('Anul trebuie să aibă 4 cifre.'),
  query('direction').optional().isIn(['in', 'out']).withMessage('Tipul trebuie să fie intrare sau ieșire.'),
  query('cancelled').optional().isIn(['true']).withMessage('Filtrul pentru anulate este invalid.'),
  query('q').optional().isString().withMessage('Căutarea este invalidă.'),
];

export const entryIdParam = param('id').isInt({ min: 1, max: INT_MAX }).withMessage('Identificator invalid.');
export const yearParam = param('year').matches(fourDigitYear).withMessage('Anul trebuie să aibă 4 cifre.');

const subjectRule = body('subject').custom(nonEmptyText('Scrie pentru ce e numărul.'));
const counterpartyRule = body('counterparty').optional({ values: 'null' }).isString()
  .withMessage('Câmpul „Către / de la” este invalid.');

export const takeNumberBody = [
  body('direction').isIn(['in', 'out']).withMessage('Tipul trebuie să fie intrare sau ieșire.'),
  subjectRule,
  counterpartyRule,
];

export const updateTextBody = [subjectRule, counterpartyRule];

export const cancelBody = [body('reason').custom(nonEmptyText('Scrie motivul anulării.'))];

export const startNumberBody = [
  body('startNumber').isInt({ min: 1, max: INT_MAX }).withMessage('Numărul de pornire trebuie să fie un număr pozitiv.'),
];
