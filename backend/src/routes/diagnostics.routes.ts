import { Router } from 'express';
import { PhoneCleanupController } from '../controllers/PhoneCleanupController';
import { DiagnosticsController } from '../controllers/DiagnosticsController';
import { authenticate, authorize, requireAdmin } from '../middleware/auth';
import { body } from 'express-validator';
import { validate } from '../middleware/validation';

const router = Router();
const phoneController = new PhoneCleanupController();
const diagnosticsController = new DiagnosticsController();

// All routes require authentication and manage_members permission
const requireManageMembers = [authenticate, authorize('manage_members')];

// ==================== Phone Diagnostics ====================

/**
 * GET /api/v1/diagnostics/phone/invalid
 * Get all members with invalid phone numbers
 */
router.get('/phone/invalid', requireManageMembers, phoneController.getInvalidPhones);

/**
 * POST /api/v1/diagnostics/phone/fix
 * Fix phone numbers for selected members
 */
router.post(
  '/phone/fix',
  requireManageMembers,
  validate([
    body('memberIds')
      .isArray({ min: 1 })
      .withMessage('memberIds must be a non-empty array'),
    body('memberIds.*').isInt().withMessage('Each member ID must be an integer'),
  ]),
  phoneController.fixPhoneNumbers
);

// ==================== Family Diagnostics ====================

/**
 * GET /api/v1/diagnostics/families/duplicates
 * Find duplicate families (spouses as heads of separate families)
 */
router.get('/families/duplicates', requireManageMembers, diagnosticsController.getDuplicateFamilies);

/**
 * POST /api/v1/diagnostics/families/merge
 * Merge two duplicate families
 */
router.post(
  '/families/merge',
  requireManageMembers,
  validate([
    body('keepFamilyId')
      .isInt()
      .withMessage('keepFamilyId must be an integer'),
    body('removeFamilyId')
      .isInt()
      .withMessage('removeFamilyId must be an integer'),
    body('newHeadOfHouseholdId')
      .optional()
      .isInt()
      .withMessage('newHeadOfHouseholdId must be an integer'),
  ]),
  diagnosticsController.mergeFamilies
);

// ==================== Member Diagnostics ====================

/**
 * GET /api/v1/diagnostics/members/duplicates
 * Find duplicate members (same name and birth date)
 */
router.get('/members/duplicates', requireManageMembers, diagnosticsController.getDuplicateMembers);

/**
 * POST /api/v1/diagnostics/members/merge
 * Merge two duplicate members
 */
router.post(
  '/members/merge',
  // Only an administrator: the merge deletes one record and can move a sign-in account to another person
  authenticate,
  requireAdmin,
  validate([
    body('keepMemberId')
      .isInt()
      .withMessage('keepMemberId must be an integer'),
    body('removeMemberId')
      .isInt()
      .withMessage('removeMemberId must be an integer'),
  ]),
  diagnosticsController.mergeMembers
);

// ==================== Contact Diagnostics ====================

/**
 * GET /api/v1/diagnostics/contacts/duplicate-phones
 * Find duplicate phone numbers
 */
router.get('/contacts/duplicate-phones', requireManageMembers, diagnosticsController.getDuplicatePhones);

/**
 * GET /api/v1/diagnostics/contacts/duplicate-emails
 * Find duplicate emails
 */
router.get('/contacts/duplicate-emails', requireManageMembers, diagnosticsController.getDuplicateEmails);

// ==================== Empty Families ====================

/**
 * GET /api/v1/diagnostics/families/empty
 * Find families with no active members
 */
router.get('/families/empty', requireManageMembers, diagnosticsController.getEmptyFamilies);

/**
 * DELETE /api/v1/diagnostics/families/:familyId
 * Delete a family with no active members
 */
router.delete('/families/:familyId', requireManageMembers, diagnosticsController.deleteFamily);

// ==================== Adult Dependents ====================

/**
 * GET /api/v1/diagnostics/members/adult-dependents
 * Find unregistered members (dependents) who are now adults (18+)
 */
router.get('/members/adult-dependents', requireManageMembers, diagnosticsController.getAdultDependents);

/**
 * POST /api/v1/diagnostics/members/mark-inactive
 * Mark adult dependents as inactive in bulk
 */
router.post(
  '/members/mark-inactive',
  requireManageMembers,
  validate([
    body('memberIds')
      .isArray({ min: 1 })
      .withMessage('memberIds must be a non-empty array'),
    body('memberIds.*').isInt().withMessage('Each member ID must be an integer'),
  ]),
  diagnosticsController.markDependentsInactive
);

export default router;
