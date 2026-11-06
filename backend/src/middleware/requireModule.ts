import { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import { config } from '../config/env';
import { ModuleKey, MODULE_ROUTE_PREFIXES, isOpenRoute } from '../modules/modules';
import { SettingsService } from '../services/SettingsService';
import { ForbiddenError } from '../utils/errors';

export const MODULE_DISABLED_MESSAGE = 'Acest modul nu este activ.';

let settings: SettingsService | null = null;

/** Refuses the request when the church switched the module off. Reads the cached settings, so a change applies at once. */
export function requireModule(key: ModuleKey): RequestHandler {
  return async (_req: Request, _res: Response, next: NextFunction) => {
    try {
      settings ??= new SettingsService();
      const { disabledModules } = await settings.getChurchIdentity();
      if ((disabledModules as string[]).includes(key)) return next(new ForbiddenError(MODULE_DISABLED_MESSAGE));
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Puts the module gate in front of every route prefix of every module; call before mounting the routes. */
export function mountModuleGates(app: Pick<Express, 'use'>, apiPrefix: string = config.server.apiPrefix): void {
  for (const [key, prefixes] of Object.entries(MODULE_ROUTE_PREFIXES)) {
    const gate = requireModule(key as ModuleKey);
    const handler: RequestHandler = (req, res, next) => (isOpenRoute(key as ModuleKey, req.method, req.path) ? next() : gate(req, res, next));
    for (const prefix of prefixes) app.use(`${apiPrefix}${prefix}`, handler);
  }
}
