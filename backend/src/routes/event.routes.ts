import { Router } from 'express';
import { body } from 'express-validator';
import { EventController } from '../controllers/EventController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const eventController = new EventController();

// Get available years with events
router.get(
  '/years',
  authenticate,
  authorize('view_events'),
  eventController.getAvailableYears.bind(eventController)
);

// Get statistics for a specific year
router.get(
  '/statistics/:year',
  authenticate,
  authorize('view_events'),
  eventController.getStatistics.bind(eventController)
);

// Get all events with optional filters
router.get(
  '/',
  authenticate,
  authorize('view_events'),
  eventController.getAllEvents.bind(eventController)
);

// Get event by ID
router.get(
  '/:id',
  authenticate,
  authorize('view_events'),
  eventController.getEventById.bind(eventController)
);

// Create new event
router.post(
  '/',
  authenticate,
  authorize('manage_events'),
  validate([
    body('event_type')
      .isIn(['baptism', 'blessing', 'wedding', 'ordination', 'funeral'])
      .withMessage('Tipul evenimentului nu este valid'),
    body('event_date')
      .isISO8601()
      .withMessage('Data evenimentului trebuie să fie în format valid (YYYY-MM-DD)'),
    body('description')
      .optional()
      .trim(),
    // Baptism fields
    body('baptism_names')
      .if(body('event_type').equals('baptism'))
      .notEmpty()
      .withMessage('Numele celor botezați este obligatoriu'),
    body('baptism_count')
      .if(body('event_type').equals('baptism'))
      .isInt({ min: 1 })
      .withMessage('Numărul de botezați trebuie să fie cel puțin 1'),
    // Blessing fields
    body('blessing_parents_names')
      .if(body('event_type').equals('blessing'))
      .notEmpty()
      .withMessage('Numele părinților este obligatoriu'),
    body('blessing_child_name')
      .if(body('event_type').equals('blessing'))
      .notEmpty()
      .withMessage('Numele copilului este obligatoriu'),
    body('blessing_child_birthdate')
      .if(body('event_type').equals('blessing'))
      .isISO8601()
      .withMessage('Data nașterii copilului este obligatorie'),
    // Wedding fields
    body('wedding_bride_name')
      .if(body('event_type').equals('wedding'))
      .notEmpty()
      .withMessage('Numele miresei este obligatoriu'),
    body('wedding_groom_name')
      .if(body('event_type').equals('wedding'))
      .notEmpty()
      .withMessage('Numele mirelui este obligatoriu'),
    // Ordination fields
    body('ordination_person_name')
      .if(body('event_type').equals('ordination'))
      .notEmpty()
      .withMessage('Numele persoanei ordinate este obligatoriu'),
    body('ordination_role')
      .if(body('event_type').equals('ordination'))
      .notEmpty()
      .withMessage('Rolul ordinării este obligatoriu'),
    // Funeral fields
    body('funeral_deceased_name')
      .if(body('event_type').equals('funeral'))
      .notEmpty()
      .withMessage('Numele celui decedat este obligatoriu'),
    // Common fields
    body('officiating_ministers')
      .optional()
      .trim(),
  ]),
  eventController.createEvent.bind(eventController)
);

// Update event
router.put(
  '/:id',
  authenticate,
  authorize('manage_events'),
  validate([
    body('event_type')
      .optional()
      .isIn(['baptism', 'blessing', 'wedding', 'ordination', 'funeral'])
      .withMessage('Tipul evenimentului nu este valid'),
    body('event_date')
      .optional()
      .isISO8601()
      .withMessage('Data evenimentului trebuie să fie în format valid (YYYY-MM-DD)'),
    body('description')
      .optional()
      .trim(),
  ]),
  eventController.updateEvent.bind(eventController)
);

// Delete event
router.delete(
  '/:id',
  authenticate,
  authorize('manage_events'),
  eventController.deleteEvent.bind(eventController)
);

export default router;
