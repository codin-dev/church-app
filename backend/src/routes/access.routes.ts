import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { AccessController } from '../controllers/AccessController';
import { authenticate, requireAdmin } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { HistoryController } from '../controllers/HistoryController';
import { historyValidators } from './historyValidators';

const router = Router();
const controller = new AccessController();
const history = new HistoryController();

const id = param('id').isInt({ min: 1 }).withMessage('ID invalid');
const roleId = param('roleId').isInt({ min: 1 }).withMessage('ID de rol invalid');
const permissionsArray = (optional: boolean) => {
  const chain = body('permissions');
  return (optional ? chain.optional() : chain).isArray().withMessage('Permisiunile trebuie trimise ca listă');
};
const permissionItems = body('permissions.*').isString().withMessage('Permisiune invalidă');
const description = body('description').optional({ values: 'null' }).isString().isLength({ max: 500 })
  .withMessage('Descrierea poate avea cel mult 500 de caractere');

// Everything here is for administrators only, whatever permissions a role holds.
router.use(authenticate, requireAdmin);

router.get('/users', controller.listUsers);
router.post('/users/invite', validate([
  body('email').isEmail().withMessage('Adresa de email nu este validă.'),
  body('memberId').optional({ values: 'null' }).isInt({ min: 1 }).withMessage('Membru invalid'),
  body('displayName').optional({ values: 'null' }).isString().isLength({ max: 120 }).withMessage('Nume invalid'),
  body('roleIds').optional().isArray().withMessage('Rolurile trebuie trimise ca listă'),
  body('roleIds.*').isInt({ min: 1 }).withMessage('Rol invalid'),
]), controller.invite);
router.get('/users/:id', validate([id]), controller.getUser);
router.get('/users/:id/history', validate(historyValidators), history.forUser);
router.put('/users/:id/roles/:roleId', validate([id, roleId]), controller.assignRole);
router.delete('/users/:id/roles/:roleId', validate([id, roleId]), controller.revokeRole);
router.post('/users/:id/deactivate', validate([id]), controller.deactivate);
router.post('/users/:id/reactivate', validate([id]), controller.reactivate);
router.post('/users/:id/revoke-sessions', validate([id]), controller.revokeSessions);
router.post('/users/:id/send-password-reset', validate([id]), controller.sendPasswordReset);
router.put('/users/:id/email', validate([
  id, body('email').isString().trim().isEmail().withMessage('Adresa de email nu este validă.'),
]), controller.changeEmail);
router.put('/users/:id/member', validate([
  id, body('memberId').isInt({ min: 1 }).withMessage('Membru invalid'),
]), controller.linkMember);

router.get('/members-without-account', validate([
  query('search').optional().isString().isLength({ max: 100 }),
]), controller.membersWithoutAccount);

router.get('/roles', controller.listRoles);
router.post('/roles', validate([
  body('displayName').isString().trim().isLength({ min: 1, max: 80 }).withMessage('Numele rolului este obligatoriu.'),
  description, permissionsArray(false), permissionItems,
]), controller.createRole);
router.get('/roles/:id', validate([id]), controller.getRole);
router.get('/roles/:id/history', validate(historyValidators), history.forRole);
router.put('/roles/:id', validate([
  id,
  body('displayName').optional().isString().trim().isLength({ min: 1, max: 80 }).withMessage('Nume de rol invalid'),
  description, permissionsArray(true), permissionItems,
]), controller.updateRole);
router.delete('/roles/:id', validate([id]), controller.deleteRole);
router.post('/roles/:id/duplicate', validate([id]), controller.duplicateRole);

router.get('/zones', controller.zones);
router.get('/who-can', validate([
  query('permission').isString().matches(/^[a-z_]+$/).withMessage('Permisiune invalidă'),
]), controller.whoCan);

export default router;
