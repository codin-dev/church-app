import { AddressQualityController } from '../controllers/AddressQualityController';
import { Router } from 'express';
import { body, param } from 'express-validator';
import { CommunityMapController } from '../controllers/CommunityMapController';
import { authenticate, authorize, requireAdmin } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { DENSITY_SCALE, NEARBY_RADII } from '../types/communityMap';

import geocodingComparisons from './geocodingComparison.routes';
const router = Router();
const controller = new CommunityMapController();

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
router.use(authenticate, authorize('view_community_map'));
router.get('/overview', controller.overview);

// authorize accepts any one permission, so require each grant separately.
router.use(authorize('view_map_locations'), authorize('view_members'));
router.get('/changes', controller.changes);
router.get('/points', controller.points);
const pointId = param('id').isInt({ min: 1, max: 2147483647 }).withMessage('Identificator invalid.');
const filters = [
  body().isObject().withMessage('Filtre invalide.'),
  body('minAge').optional().custom(value => Number.isInteger(value) && value >= 0 && value <= 130)
    .withMessage('Vârsta minimă este invalidă.'),
  body('maxAge').optional().custom((value, { req }) => Number.isInteger(value) && value >= 0 && value <= 130
    && (req.body.minAge === undefined || value >= req.body.minAge)).withMessage('Vârsta maximă este invalidă.'),
  body('gender').optional().custom(value => value === 'F' || value === 'M').withMessage('Gen invalid.'),
  body('membership').optional().custom(value => value === 'registered' || value === 'adherent')
    .withMessage('Tip de apartenență invalid.'),
  body('locality').optional().isString().bail().trim()
    .custom(value => value.length > 0 && value.length <= 255 && !value.includes('\0')).withMessage('Localitate invalidă.'),
  body('tagId').optional().custom(value => Number.isInteger(value) && value > 0 && value <= 2147483647)
    .withMessage('Etichetă invalidă.'),
];
router.post('/density/addresses', validate([
  ...filters,
  body('x').custom(value => Number.isInteger(value) && Math.abs(value) <= 180 * DENSITY_SCALE).withMessage('Zonă invalidă.'),
  body('y').custom(value => Number.isInteger(value) && Math.abs(value) <= 90 * DENSITY_SCALE).withMessage('Zonă invalidă.'),
]), controller.densityAddresses);
router.post('/points', validate(filters), controller.points);
router.get('/points/:id', validate([pointId]), controller.occupants);
router.post('/points/:id', validate([pointId, ...filters]), controller.occupants);
router.post('/nearby', validate([
  body().isObject().withMessage('Căutare invalidă.'),
  body('memberId').optional().custom(value => Number.isInteger(value) && value > 0 && value <= 2147483647)
    .withMessage('Membru invalid.'),
  body('radius').custom(value => NEARBY_RADII.some(radius => radius === value)).withMessage('Rază invalidă.'),
]), controller.nearby);

const churchLocationVersion = body('version').custom(value => typeof value === 'string' && /^\d{1,15}$/.test(value))
  .withMessage('Redeschide harta pentru a vedea poziția actuală.');
router.get('/church-location', authorize('manage_settings'), controller.previewChurchLocation);
router.put('/church-location/publication', requireAdmin, validate([
  churchLocationVersion,
  body('published').custom(value => typeof value === 'boolean').withMessage('Opțiune de publicare invalidă.'),
]), controller.publishChurchLocation);

router.put('/church-location', authorize('manage_settings'), validate([
  body('version').optional().custom(value => typeof value === 'string' && /^\d{1,15}$/.test(value))
    .withMessage('Redeschide harta pentru a vedea poziția actuală.'),
  body('latitude').custom(n => Number.isFinite(n) && Math.abs(n) <= 85.051128).withMessage('Latitudine invalidă.'),
  body('longitude').custom(n => Number.isFinite(n) && Math.abs(n) <= 180).withMessage('Longitudine invalidă.'),
]), controller.confirmChurchLocation);

router.get('/pins', controller.pins);
router.post('/search', validate([
  body('name').isString().withMessage('Scrieți un nume.').bail().trim()
    .custom(value => !value.includes('\0')).withMessage('Nume invalid.').bail().isLength({ min: 2, max: 255 })
    .withMessage('Scrieți între 2 și 255 de caractere.'),
]), controller.search);
router.get('/members/:id', validate([
  param('id').isInt({ min: 1, max: 2147483647 }).withMessage('Identificator invalid.'),
]), controller.details);

router.use('/address-quality/comparisons', geocodingComparisons);

const quality = new AddressQualityController();
router.post('/address-quality', validate([
  body('search').optional().custom(value => typeof value === 'string' && value.length <= 255 && !value.includes('\0')).withMessage('Căutare invalidă.'),
  body('category').optional().custom(value => typeof value === 'string' &&
    ['all', 'missing', 'unmatched', 'locality', 'street', 'house', 'confirmed'].includes(value))
    .withMessage('Categorie invalidă.'),
  body('page').optional().custom(n => Number.isInteger(n) && n > 0 && n <= 1000000)
    .withMessage('Pagină invalidă.'),
]), quality.list);

const editChecks = [
  param('id').isInt({ min: 1, max: 2147483647 }).withMessage('Identificator invalid.'),
  body('version').custom(value => typeof value === 'string' && /^\d+:(\d+|-)$/.test(value))
    .withMessage('Reîncarcă fișa înainte de salvare.'),
];

router.put('/members/:id/pin', authorize('edit_members'), validate([
  ...editChecks,
  body('latitude').custom(n => Number.isFinite(n) && Math.abs(n) <= 90).withMessage('Latitudine invalidă.'),
  body('longitude').custom(n => Number.isFinite(n) && Math.abs(n) <= 180).withMessage('Longitudine invalidă.'),
]), quality.confirm);

router.put('/members/:id/address', authorize('edit_members'), validate([
  ...editChecks,
  body('address').isObject().withMessage('Adresă invalidă.'),
  ...['city', 'street', 'street_no', 'block_no', 'stairway'].map(field =>
    body('address.address_' + field).custom(value => typeof value === 'string' &&
      !value.includes('\0') && value.length <= (['city', 'street'].includes(field) ? 255 : 50))
      .withMessage('Verifică datele adresei.').bail().trim()),
  body(['address.address_floor', 'address.address_appartment_no'])
    .custom(n => n === null || (Number.isInteger(n) && n >= -2147483648 && n <= 2147483647))
    .withMessage('Etajul și apartamentul trebuie să fie numere întregi.'),
]), quality.edit);

export default router;
