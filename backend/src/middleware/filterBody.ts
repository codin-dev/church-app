import type { RequestHandler } from 'express';
import { ValidationError } from '../utils/errors';

/** Keep pagination and download format compatible with GET. Reject misplaced filters
 * instead of silently returning a broader list or export. Run after authorization. */
export function filterBody(...publicKeys: string[]): RequestHandler {
  return (req, _res, next) => {
    const post = req.method === 'POST';
    if (Object.keys(req.query).some(key => post || !publicKeys.includes(key))) {
      throw new ValidationError('Trimiteți filtrele prin POST în corpul cererii.');
    }
    const input = post ? req.body : req.query;
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        (post && !req.is('application/json')) ||
        Object.values(input).some(value => !['string', 'number', 'boolean'].includes(typeof value))) {
      throw new ValidationError('Formatul filtrelor nu este valid.');
    }
    req.body = Object.fromEntries(Object.entries(input).map(([key, value]) => [key, String(value)]));
    next();
  };
}
