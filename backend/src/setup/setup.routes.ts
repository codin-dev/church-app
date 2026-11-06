import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { body } from 'express-validator';
import { authenticate, requireAdmin } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { AppError } from '../utils/errors';
import { STARTER_TEMPLATE_KEYS } from '../starterTemplates';
import { BackupRunService } from './BackupRunService';
import { DomainService } from './DomainService';
import { SetupController } from './SetupController';
import { SetupService } from './SetupService';

export const NOT_FOUND_MESSAGE = 'Ruta nu a fost găsită';

/** 404 once the setup is complete, so the claim routes look like they were never there */
export function requireActiveSetup(setup: Pick<SetupService, 'isComplete'> = new SetupService()): RequestHandler {
  return async (_req: Request, _res: Response, next: NextFunction) => {
    try {
      if (await setup.isComplete()) return next(new AppError(404, NOT_FOUND_MESSAGE));
      next();
    } catch (error) {
      next(error);
    }
  };
}

const DOMAIN_MESSAGE = 'Domeniul nu este valid.';
const codeRule = () => body('code').isString().isLength({ min: 1, max: 32 }).withMessage('Codul de configurare nu este corect.');

/** Pass authLimiter as `limiter`: apiLimiter skips requests with an Authorization header. Status is not limited that way, the frontend reads it on every navigation */
export function createSetupRouter(setup = new SetupService(), limiter: RequestHandler = (_req, _res, next) => next(), domain = new DomainService(), backup = new BackupRunService()): Router {
  const router = Router();
  const controller = new SetupController(setup, undefined, domain, backup);
  const active = requireActiveSetup(setup);

  router.get('/status', controller.status);
  // Everything below the status route is closed once the setup is complete, including routes added later
  router.use(active);
  router.post('/verify-code', limiter, validate([codeRule()]), controller.verifyCode);
  router.post(
    '/admin',
    limiter,
    validate([
      codeRule(),
      body('email').isString().isLength({ max: 255 }).isEmail().withMessage('Adresa de email nu este validă.'),
      body('password').isString().isLength({ min: 8, max: 128 }).withMessage('Parola trebuie să aibă între 8 și 128 de caractere.'),
    ]),
    controller.createAdmin
  );

  // The rest of the wizard needs the administrator's token. No auth limiter here: a real wizard makes more calls than its bucket
  const admin = [authenticate, requireAdmin];
  router.put(
    '/steps/:step', ...admin,
    validate([body('state').isString().withMessage('Starea pasului nu este validă.').isIn(['done', 'skipped']).withMessage('Starea pasului nu este validă.')]),
    controller.setStep
  );
  router.post(
    '/template', ...admin,
    validate([body('key').isString().withMessage('Șablonul ales nu există.').isIn([...STARTER_TEMPLATE_KEYS]).withMessage('Șablonul ales nu există.')]),
    controller.applyTemplate
  );
  router.post(
    '/leader', ...admin,
    validate([
      body('firstName').isString().withMessage('Prenumele este obligatoriu.').trim().isLength({ min: 1, max: 255 }).withMessage('Prenumele este obligatoriu.'),
      body('lastName').isString().withMessage('Numele este obligatoriu.').trim().isLength({ min: 1, max: 255 }).withMessage('Numele este obligatoriu.'),
      body('gender').isString().withMessage('Sexul nu este valid.').isIn(['M', 'F']).withMessage('Sexul nu este valid.'),
      body('birthDate').isString().withMessage('Data nașterii nu este validă.').isDate({ format: 'YYYY-MM-DD', strictMode: true }).withMessage('Data nașterii nu este validă.')
        .custom(value => new Date(`${value}T00:00:00Z`).getTime() <= Date.now()).withMessage('Data nașterii nu este validă.'),
      body('isAdmin').isBoolean({ strict: true }).withMessage('Alegerea nu este validă.'),
    ]),
    controller.createLeader
  );
  const domainRule = () => body('domain').isString().withMessage(DOMAIN_MESSAGE).isLength({ min: 1, max: 253 }).withMessage(DOMAIN_MESSAGE);
  router.post('/domain/check', ...admin, validate([domainRule()]), controller.checkDomain);
  router.post('/domain/apply', ...admin, validate([domainRule()]), controller.applyDomain);
  // Takes no input: the folder, the uploads and the secrets file come from the server's environment
  router.post('/backup/run', ...admin, controller.runBackup);
  router.post('/legal-acknowledgement', ...admin, controller.acknowledgeLegal);
  router.post('/complete', ...admin, controller.complete);
  return router;
}
