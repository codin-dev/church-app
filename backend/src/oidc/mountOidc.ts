import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type Provider from 'oidc-provider';
import { createInteractionRouter } from './interaction.routes';
import { OidcClientRepository } from './OidcClientRepository';
import { getProvider, OIDC_INTERACTION_PATH, OIDC_MOUNT_PATH } from './provider';

const clients = new OidcClientRepository();

const oidcLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  handler: (_req, res) => {
    res.status(429).json({ error: 'Prea multe cereri. Încercați din nou peste un minut.' });
  },
});

/** Every OIDC route answers 404 until an administrator connects a hub; read per request so it applies at once. */
const requireActiveClient: RequestHandler = (_req, res, next) => {
  clients.hasActive().then((active) => {
    if (active) next();
    else res.status(404).json({ error: 'not_found' });
  }, next);
};

const callbacks = new WeakMap<Provider, ReturnType<Provider['callback']>>();

function providerHandler(req: Request, res: Response, next: NextFunction): void {
  getProvider().then((provider) => {
    let callback = callbacks.get(provider);
    if (!callback) {
      callback = provider.callback();
      callbacks.set(provider, callback);
    }
    return callback(req, res);
  }).catch(next);
}

/**
 * Mounts the provider under /api/v1/oidc. It must come before express.json() and express.urlencoded():
 * oidc-provider reads the raw request bodies itself.
 */
export function mountOidc(app: Express): void {
  app.use(OIDC_MOUNT_PATH, oidcLimiter, requireActiveClient);
  app.use(OIDC_INTERACTION_PATH, createInteractionRouter());
  app.use(OIDC_MOUNT_PATH, providerHandler);
}
