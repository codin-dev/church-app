import { body, param, query } from 'express-validator';
import { todayInBucharest } from '../utils/bucharestDate';

const VISIBILITY = ['draft', 'members', 'public'];
const PROJECT_STATUS = ['active', 'archived'];
const TARGET_MODE = ['fixed', 'open', 'none'];
const DISPLAY_STYLE = ['bar', 'bricks'];
const STAGE_STATUS = ['planned', 'active', 'completed'];

export const MAX_AMOUNT = 10_000_000;

const hasAtMostTwoDecimals = (n: number) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;

/** Shared money rule: number, > 0, <= 10.000.000, at most 2 decimals. Throws `message` otherwise. */
export const amountRule = (message: string) => (value: unknown): true => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0
    || value > MAX_AMOUNT || !hasAtMostTwoDecimals(value)) {
    throw new Error(message);
  }
  return true;
};

export const idParam = param('id').isInt({ min: 1 }).withMessage('Identificator invalid.');
export const stageIdParam = param('stageId').isInt({ min: 1 }).withMessage('Identificator invalid.');

// `required` = POST (full body); otherwise PUT (partial update, only present fields are validated).
const field = (name: string, required: boolean) =>
  required ? body(name) : body(name).optional();

const buildProjectBody = (required: boolean) => [
  field('title', required).isString().trim().isLength({ min: 2, max: 200 })
    .withMessage('Titlul trebuie să aibă între 2 și 200 de caractere.'),
  // POST: an empty slug means "generate it from the title". PUT: an empty slug is refused.
  ...(required ? [] : [
    body('slug').optional().custom((value) => {
      if (typeof value === 'string' && value.trim() === '') throw new Error('Adresa nu poate fi goală.');
      return true;
    }),
  ]),
  body('slug').optional({ values: 'falsy' }).isString().isLength({ max: 120 })
    .matches(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .withMessage('Adresa poate conține doar litere mici, cifre și cratime.'),
  body('description').optional({ values: 'null' }).isString().isLength({ max: 5000 })
    .withMessage('Descrierea poate avea cel mult 5000 de caractere.'),
  field('visibility', required).isIn(VISIBILITY).withMessage('Vizibilitate invalidă.'),
  field('status', required).isIn(PROJECT_STATUS).withMessage('Stare invalidă.'),
  body('contributionInfo').optional({ values: 'null' }).isString().isLength({ max: 2000 })
    .withMessage('Informațiile despre contribuții pot avea cel mult 2000 de caractere.'),
];

const buildStageBody = (required: boolean) => [
  field('title', required).isString().trim().isLength({ min: 2, max: 200 })
    .withMessage('Titlul trebuie să aibă între 2 și 200 de caractere.'),
  body('description').optional({ values: 'null' }).isString().isLength({ max: 2000 })
    .withMessage('Descrierea poate avea cel mult 2000 de caractere.'),
  field('targetMode', required).isIn(TARGET_MODE).withMessage('Tip de obiectiv invalid.'),
  body('targetAmount').custom((value, { req }) => {
    const missing = value === undefined || value === null || value === '';
    if (missing) {
      // On PUT the "fixed needs an amount" rule runs in the service, on the merged stage.
      if (required && req.body.targetMode === 'fixed') throw new Error('Introdu suma necesară.');
      return true;
    }
    return amountRule('Suma necesară trebuie să fie între 0,01 și 10.000.000, cu cel mult 2 zecimale.')(value);
  }),
  body('autoThresholds').optional().isBoolean().withMessage('Valoare invalidă pentru milestone-urile automate.'),
  body('displayStyle').optional().isIn(DISPLAY_STYLE).withMessage('Stil de afișare invalid.'),
  body('brickValue').optional({ values: 'null' })
    .custom(amountRule('Valoarea unei cărămizi trebuie să fie între 0,01 și 10.000.000, cu cel mult 2 zecimale.')),
  body('status').optional().isIn(STAGE_STATUS).withMessage('Stare invalidă.'),
  body('isPublic').optional().isBoolean().withMessage('Valoare invalidă pentru vizibilitatea etapei.'),
  body('completedAt').optional({ values: 'null' }).isISO8601()
    .withMessage('Data finalizării este invalidă.'),
  body('thresholds').optional().isArray({ max: 20 })
    .withMessage('Etapa poate avea cel mult 20 de milestone-uri.'),
  body('thresholds.*.amount')
    .custom(amountRule('Fiecare milestone trebuie să aibă o sumă între 0,01 și 10.000.000, cu cel mult 2 zecimale.')),
  body('thresholds.*.label').isString().isLength({ min: 1, max: 200 })
    .withMessage('Fiecare milestone trebuie să aibă o descriere de până la 200 de caractere.'),
  body('thresholds').custom((value) => {
    if (!Array.isArray(value)) return true;
    const increasing = value.every((t, i) => i === 0 || Number(t.amount) > Number(value[i - 1].amount));
    if (!increasing) throw new Error('Pragurile trebuie să aibă sume diferite, de la mic la mare.');
    return true;
  }),
];

export const projectBody = buildProjectBody(true);
export const projectUpdateBody = buildProjectBody(false);
export const stageBody = buildStageBody(true);
export const stageUpdateBody = buildStageBody(false);

export const stageOrderBody = [
  body('stageIds').isArray({ min: 1 }).withMessage('Lista etapelor este obligatorie.'),
  body('stageIds.*').isInt({ min: 1 }).toInt().withMessage('Lista etapelor conține un id invalid.'),
];

export const cidParam = param('cid').isInt({ min: 1 }).withMessage('Identificator invalid.');

const isRealDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

const buildContributionBody = (required: boolean) => [
  field('kind', required).isIn(['individual', 'aggregate']).withMessage('Tip de contribuție invalid.'),
  body('amount').custom((value) => {
    if (!required && value === undefined) return true;
    return amountRule('Suma trebuie să fie între 0,01 și 10.000.000, cu cel mult 2 zecimale.')(value);
  }),
  body('contributedOn').custom((value) => {
    if (!required && value === undefined) return true;
    if (typeof value !== 'string' || !isRealDate(value)) throw new Error('Data contribuției este invalidă.');
    if (value > todayInBucharest()) throw new Error('Data nu poate fi în viitor.');
    return true;
  }),
  body('stageId').optional({ values: 'null' }).isInt({ min: 1 }).toInt().withMessage('Etapă invalidă.'),
  body('memberId').optional({ values: 'null' }).isInt({ min: 1 }).toInt().withMessage('Membru invalid.'),
  body('method').optional({ values: 'null' }).isIn(['cash', 'transfer', 'card'])
    .withMessage('Alege cum a fost dată contribuția.'),
  body('description').optional({ values: 'null' }).isString().isLength({ max: 200 })
    .withMessage('Descrierea poate avea cel mult 200 de caractere.'),
  body('envelopeCount').optional({ values: 'null' }).isInt({ min: 1, max: 100000 }).toInt()
    .withMessage('Numărul de plicuri trebuie să fie un număr întreg pozitiv.'),
  body('internalNote').optional({ values: 'null' }).isString().isLength({ max: 2000 })
    .withMessage('Nota internă poate avea cel mult 2000 de caractere.'),
];

export const contributionBody = buildContributionBody(true);
export const contributionUpdateBody = buildContributionBody(false);

export const contributionQuery = [
  query('stageId').optional().custom((v) => v === 'none' || /^[1-9]\d*$/.test(String(v)))
    .withMessage('Etapă invalidă.'),
  query('kind').optional().isIn(['individual', 'aggregate']).withMessage('Tip de contribuție invalid.'),
  query('from').optional().custom((v) => isRealDate(String(v))).withMessage('Data de început este invalidă.'),
  query('to').optional().custom((v) => isRealDate(String(v))).withMessage('Data de sfârșit este invalidă.'),
  query('page').optional().isInt({ min: 1 }).withMessage('Pagină invalidă.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limita trebuie să fie între 1 și 100.'),
];

export const publicContributionQuery = [
  query('stageId').optional().isInt({ min: 1 }).withMessage('Etapă invalidă.'),
  query('page').optional().isInt({ min: 1, max: 10000 }).withMessage('Pagină invalidă.'),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limita trebuie să fie între 1 și 50.'),
];
