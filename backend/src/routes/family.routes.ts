import { Router } from 'express';
import { body, param } from 'express-validator';
import { FamilyController } from '../controllers/FamilyController';
import { validate } from '../middleware/validation';
import { authenticate, authorize, requireAdmin } from '../middleware/auth';
import { HistoryController } from '../controllers/HistoryController';
import { historyValidators } from './historyValidators';

const router = Router();
const familyController = new FamilyController();
const historyController = new HistoryController();

// Change history stays with administrators: it shows past personal data too
router.get(
  '/:id/history',
  authenticate,
  requireAdmin,
  validate(historyValidators),
  historyController.forFamily
);

// Members can view their own family
router.get(
  '/my-family',
  authenticate,
  familyController.getMyFamily
);

// Get all families with stats (for families list page)
router.get(
  '/stats',
  authenticate,
  authorize('view_members'),
  familyController.getAllFamiliesWithStats
);

// Get all families for a specific member
router.get(
  '/member/:memberId',
  authenticate,
  authorize('view_members'),
  familyController.getFamiliesByMember
);

router.get(
  '/',
  authenticate,
  authorize('view_members'),
  familyController.getAllFamilies
);

router.get(
  '/:id',
  authenticate,
  authorize('view_members'),
  familyController.getFamilyById
);

router.get(
  '/:id/members',
  authenticate,
  authorize('view_members'),
  familyController.getFamilyWithMembers
);

// Get family with all relationships
// Members can view their own family, admins can view all
router.get(
  '/:id/relationships',
  authenticate,
  familyController.getFamilyWithRelationships
);

// Create family with relationships
router.post(
  '/with-relationships',
  authenticate,
  authorize('manage_members'),
  validate([
    body('familyName')
      .trim()
      .notEmpty()
      .withMessage('Numele familiei este obligatoriu'),
    body('headOfHouseholdId')
      .isInt()
      .withMessage('ID-ul capului familiei este obligatoriu'),
    body('spouseId')
      .optional()
      .isInt()
      .withMessage('ID-ul soțului/soției trebuie să fie un număr'),
    body('childrenIds')
      .optional()
      .isArray()
      .withMessage('Lista copiilor trebuie să fie un array'),
    body('spouseName')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Numele soțului/soției trebuie să fie un text'),
  ]),
  familyController.createFamilyWithRelationships
);

router.post(
  '/',
  authenticate,
  authorize('manage_members'),
  validate([
    body('familyName')
      .trim()
      .notEmpty()
      .withMessage('Numele familiei este obligatoriu'),
  ]),
  familyController.createFamily
);

router.put(
  '/:id',
  authenticate,
  authorize('manage_members'),
  validate([
    body('familyName')
      .trim()
      .notEmpty()
      .withMessage('Numele familiei este obligatoriu'),
  ]),
  familyController.updateFamily
);

// Update head of household
router.put(
  '/:id/head',
  authenticate,
  authorize('manage_members'),
  validate([
    body('headOfHouseholdId')
      .isInt()
      .withMessage('ID-ul capului familiei este obligatoriu'),
  ]),
  familyController.updateHeadOfHousehold
);

// Name of the head's spouse who is not a church member (empty removes it)
router.put(
  '/:id/spouse-name',
  authenticate,
  authorize('manage_members'),
  validate([
    param('id').isInt().withMessage('ID invalid'),
    body('spouseName')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Numele soțului/soției trebuie să fie un text'),
  ]),
  familyController.updateNonMemberSpouseName
);

// Update marriage date
router.put(
  '/:id/marriage-date',
  authenticate,
  authorize('manage_members'),
  validate([
    body('marriageDate')
      .optional()
      .isISO8601()
      .withMessage('Data căsătoriei trebuie să fie în format valid (YYYY-MM-DD)'),
  ]),
  familyController.updateMarriageDate
);

// Add member to family
router.post(
  '/:id/members',
  authenticate,
  authorize('manage_members'),
  validate([
    body('memberId')
      .isInt()
      .withMessage('ID-ul membrului este obligatoriu'),
    body('relationshipType')
      .isIn(['spouse', 'child'])
      .withMessage('Tipul relației trebuie să fie spouse sau child'),
    body('relatedMemberId')
      .optional()
      .isInt()
      .withMessage('ID-ul membrului asociat trebuie să fie un număr'),
  ]),
  familyController.addFamilyMember
);

// Remove member from family
router.delete(
  '/:id/members/:memberId',
  authenticate,
  authorize('manage_members'),
  familyController.removeFamilyMember
);

router.delete(
  '/:id',
  authenticate,
  authorize('manage_members'),
  familyController.deleteFamily
);

// Add dependent (child) to family with minimal required fields
router.post(
  '/:id/dependents',
  authenticate,
  authorize('manage_members'),
  validate([
    body('first_name')
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Prenumele este obligatoriu și trebuie să aibă între 1 și 100 caractere'),
    body('last_name')
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Numele este obligatoriu și trebuie să aibă între 1 și 100 caractere'),
    body('birth_date')
      .isDate()
      .withMessage('Data nașterii trebuie să fie o dată validă')
      .custom((value) => {
        const birthDate = new Date(value);
        const today = new Date();
        if (birthDate > today) {
          throw new Error('Data nașterii nu poate fi în viitor');
        }
        return true;
      }),
    body('gender')
      .isIn(['M', 'F'])
      .withMessage('Genul trebuie să fie M sau F'),
  ]),
  familyController.addDependent
);

export default router;
