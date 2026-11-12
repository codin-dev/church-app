import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Refuses a public form whose text fields are longer than any real answer needs (also inside lists, such as
 * the children of a registration): `max` for every field, `longer` for the few that hold more, such as notes.
 */
export const capTextFields = (max: number, longer: Record<string, number> = {}): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    const tooLong = (value: unknown, key: string): boolean => {
      if (typeof value === 'string') return value.length > (longer[key] ?? max);
      if (Array.isArray(value)) return value.some(item => tooLong(item, key));
      if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => tooLong(v, k));
      return false;
    };
    if (tooLong(req.body, '')) {
      res.status(400).json({ success: false, message: 'Unul dintre câmpuri are un text prea lung.' });
      return;
    }
    next();
  };
