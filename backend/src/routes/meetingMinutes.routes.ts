import { Router } from 'express';
import { body, query, param } from 'express-validator';
import { MeetingMinutesController } from '../controllers/MeetingMinutesController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const meetingMinutesController = new MeetingMinutesController();

// ============================================================================
// Meeting Minutes CRUD
// ============================================================================

// Get next meeting number (for UI prefill)
router.get(
  '/next-number',
  authenticate,
  authorize('create_meeting_minutes'),
  meetingMinutesController.getNextMeetingNumber
);

// Get all meeting minutes with optional filters
router.get(
  '/',
  authenticate,
  authorize('view_meeting_minutes'),
  validate([
    query('status')
      .optional()
      .isIn(['draft', 'approved'])
      .withMessage('Status invalid. Valori permise: draft, approved'),
    query('meeting_type')
      .optional()
      .isIn(['committee', 'general_assembly', 'other'])
      .withMessage('Tip întâlnire invalid. Valori permise: committee, general_assembly, other'),
    query('committee_id')
      .optional()
      .isInt()
      .withMessage('ID comitet invalid'),
    query('from_date')
      .optional()
      .isISO8601()
      .withMessage('Dată de început invalidă (format ISO8601)'),
    query('to_date')
      .optional()
      .isISO8601()
      .withMessage('Dată de sfârșit invalidă (format ISO8601)'),
  ]),
  meetingMinutesController.getAllMeetingMinutes
);

// Get a single meeting minute by ID
router.get(
  '/:id',
  authenticate,
  authorize('view_meeting_minutes'),
  validate([
    param('id')
      .isInt()
      .withMessage('ID invalid'),
  ]),
  meetingMinutesController.getMeetingMinuteById
);

// Get a meeting minute by meeting number (PV-X/YEAR)
router.get(
  '/number/:meetingNumber',
  authenticate,
  authorize('view_meeting_minutes'),
  meetingMinutesController.getMeetingMinuteByNumber
);

// Create a new meeting minute
router.post(
  '/',
  authenticate,
  authorize('create_meeting_minutes'),
  validate([
    body('meeting_date')
      .isISO8601()
      .withMessage('Data întâlnirii este obligatorie și trebuie să fie în format ISO8601'),
    body('location')
      .optional()
      .isString()
      .trim()
      .withMessage('Locația trebuie să fie un text valid'),
    body('meeting_type')
      .isIn(['committee', 'general_assembly', 'other'])
      .withMessage('Tip întâlnire invalid. Valori permise: committee, general_assembly, other'),
    body('custom_meeting_type')
      .optional()
      .isString()
      .trim()
      .withMessage('Tipul personalizat trebuie să fie un text valid'),
    body('is_regular')
      .optional()
      .isBoolean()
      .withMessage('is_regular trebuie să fie boolean'),
    body('presided_by_member_id')
      .optional()
      .isInt()
      .withMessage('ID membru invalid pentru președinte'),
    body('secretary_member_id')
      .optional()
      .isInt()
      .withMessage('ID membru invalid pentru secretar'),
    body('open_issues')
      .optional()
      .isString()
      .withMessage('Problemele deschise trebuie să fie un text valid'),
    body('next_meeting_date')
      .optional()
      .isISO8601()
      .withMessage('Data următoarei întâlniri trebuie să fie în format ISO8601'),
    body('committee_id')
      .optional()
      .isInt()
      .withMessage('ID comitet invalid'),
  ]),
  meetingMinutesController.createMeetingMinute
);

// Update a meeting minute (only drafts can be updated)
router.put(
  '/:id',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('id')
      .isInt()
      .withMessage('ID invalid'),
    body('meeting_number')
      .optional()
      .isString()
      .trim()
      .withMessage('Numărul procesului verbal trebuie să fie un text valid'),
    body('meeting_date')
      .optional()
      .isISO8601()
      .withMessage('Data întâlnirii trebuie să fie în format ISO8601'),
    body('location')
      .optional()
      .isString()
      .trim()
      .withMessage('Locația trebuie să fie un text valid'),
    body('meeting_type')
      .optional()
      .isIn(['committee', 'general_assembly', 'other'])
      .withMessage('Tip întâlnire invalid. Valori permise: committee, general_assembly, other'),
    body('custom_meeting_type')
      .optional()
      .isString()
      .trim()
      .withMessage('Tipul personalizat trebuie să fie un text valid'),
    body('is_regular')
      .optional()
      .isBoolean()
      .withMessage('is_regular trebuie să fie boolean'),
    body('presided_by_member_id')
      .optional()
      .isInt()
      .withMessage('ID membru invalid pentru președinte'),
    body('secretary_member_id')
      .optional()
      .isInt()
      .withMessage('ID membru invalid pentru secretar'),
    body('open_issues')
      .optional()
      .isString()
      .withMessage('Problemele deschise trebuie să fie un text valid'),
    body('next_meeting_date')
      .optional()
      .isISO8601()
      .withMessage('Data următoarei întâlniri trebuie să fie în format ISO8601'),
    body('committee_id')
      .optional()
      .isInt()
      .withMessage('ID comitet invalid'),
  ]),
  meetingMinutesController.updateMeetingMinute
);

// Approve a meeting minute (changes status from draft to approved)
router.post(
  '/:id/approve',
  authenticate,
  authorize('approve_meeting_minutes'),
  validate([
    param('id')
      .isInt()
      .withMessage('ID invalid'),
  ]),
  meetingMinutesController.approveMeetingMinute
);

// Delete a meeting minute (soft delete, only drafts can be deleted)
router.delete(
  '/:id',
  authenticate,
  authorize('delete_meeting_minutes'),
  validate([
    param('id')
      .isInt()
      .withMessage('ID invalid'),
  ]),
  meetingMinutesController.deleteMeetingMinute
);

// ============================================================================
// Participants Management
// ============================================================================

// Get all participants for a meeting
router.get(
  '/:meetingId/participants',
  authenticate,
  authorize('view_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
  ]),
  meetingMinutesController.getParticipants
);

// Add a participant to a meeting
router.post(
  '/:meetingId/participants',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
    body('member_id')
      .isInt()
      .withMessage('ID membru invalid'),
    body('present')
      .optional()
      .isBoolean()
      .withMessage('present trebuie să fie boolean (true = prezent, false = absent)'),
  ]),
  meetingMinutesController.addParticipant
);

// Remove a participant from a meeting
router.delete(
  '/:meetingId/participants/:memberId',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
    param('memberId')
      .isInt()
      .withMessage('ID membru invalid'),
  ]),
  meetingMinutesController.removeParticipant
);

// Clear all participants from a meeting
router.delete(
  '/:meetingId/participants',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
  ]),
  meetingMinutesController.clearParticipants
);

// ============================================================================
// Topics Management
// ============================================================================

// Get all topics for a meeting
router.get(
  '/:meetingId/topics',
  authenticate,
  authorize('view_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
  ]),
  meetingMinutesController.getTopics
);

// Create a new topic for a meeting
router.post(
  '/:meetingId/topics',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
    body('topic_order')
      .isInt()
      .withMessage('Ordinea subiectului trebuie să fie un număr întreg'),
    body('subject')
      .isString()
      .trim()
      .isLength({ min: 1 })
      .withMessage('Subiectul este obligatoriu'),
    body('content')
      .isString()
      .trim()
      .isLength({ min: 1 })
      .withMessage('Conținutul este obligatoriu'),
    body('responsible_member_id')
      .optional()
      .isInt()
      .withMessage('ID membru responsabil invalid'),
    body('deadline')
      .optional()
      .isISO8601()
      .withMessage('Termenul limită trebuie să fie în format ISO8601'),
    body('notes')
      .optional()
      .isString()
      .withMessage('Notele trebuie să fie un text valid'),
  ]),
  meetingMinutesController.createTopic
);

// Update a topic
router.put(
  '/:meetingId/topics/:topicId',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
    param('topicId')
      .isInt()
      .withMessage('ID subiect invalid'),
    body('topic_order')
      .optional()
      .isInt()
      .withMessage('Ordinea subiectului trebuie să fie un număr întreg'),
    body('subject')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1 })
      .withMessage('Subiectul nu poate fi gol'),
    body('content')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1 })
      .withMessage('Conținutul nu poate fi gol'),
    body('responsible_member_id')
      .optional()
      .isInt()
      .withMessage('ID membru responsabil invalid'),
    body('deadline')
      .optional()
      .isISO8601()
      .withMessage('Termenul limită trebuie să fie în format ISO8601'),
    body('notes')
      .optional()
      .isString()
      .withMessage('Notele trebuie să fie un text valid'),
  ]),
  meetingMinutesController.updateTopic
);

// Delete a topic
router.delete(
  '/:meetingId/topics/:topicId',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
    param('topicId')
      .isInt()
      .withMessage('ID subiect invalid'),
  ]),
  meetingMinutesController.deleteTopic
);

// Clear all topics from a meeting
router.delete(
  '/:meetingId/topics',
  authenticate,
  authorize('edit_meeting_minutes'),
  validate([
    param('meetingId')
      .isInt()
      .withMessage('ID proces verbal invalid'),
  ]),
  meetingMinutesController.clearTopics
);

// ============================================================================
// PDF Generation
// ============================================================================

// Download meeting minute as PDF (only approved minutes)
router.get(
  '/:id/download-pdf',
  authenticate,
  authorize('view_meeting_minutes'),
  validate([
    param('id')
      .isInt()
      .withMessage('ID invalid'),
  ]),
  meetingMinutesController.downloadPDF
);

export default router;
