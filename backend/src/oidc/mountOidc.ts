import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import type Provider from 'oidc-provider';
import { createInteractionRouter } from './interaction.routes';
import { OidcClientRepository } from './OidcClientRepository';
import { getProvider, OIDC_INTERACTION_PATH, OIDC_MOUNT_PATH } from './provider';

const clients = new OidcClientRepository();

/** Endpoints the hub's server calls (paths under the mount point); they all come from the hub's one IP address */
const SERVER_PATHS = new Set(['/token', '/token/revocation', '/jwks', '/.well-known/openid-configuration', '/me']);

/** Server-to-server endpoints get the high limit; the browser ones (authorization, interaction) and any other path the low one */
export function oidcLimitFor(path: string): 'server' | 'browser' {
  return SERVER_PATHS.has(path) ? 'server' : 'browser';
}

function limiter(max: number): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    max,
    handler: (_req, res) => {
      res.status(429).json({ error: 'Prea multe cereri. Încercați din nou peste un minut.' });
    },
  });
}

/** Browser requests per minute and IP: a whole congregation on the church Wi-Fi shares one address */
export const BROWSER_LIMIT = 60;
const SERVER_LIMIT = 600;

/** Fresh counters per app, so each mounted app (and each test) counts on its own */
function oidcLimiter(): RequestHandler {
  const limits = { browser: limiter(BROWSER_LIMIT), server: limiter(SERVER_LIMIT) };
  return (req, res, next) => limits[oidcLimitFor(req.path)](req, res, next);
}

/**
 * Every OIDC route answers 404 unless SONGS_HUB=on and an administrator connected a hub; both are read per request,
 * so turning SONGS_HUB off (or disconnecting) stops the provider at once, existing tokens included.
 */
const requireActiveClient: RequestHandler = (_req, res, next) => {
  if (process.env.SONGS_HUB !== 'on') {
    res.status(404).json({ error: 'not_found' });
    return;
  }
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

const openCors = cors();

/** The app-wide CORS, except for the interaction router, which answers with its own (credentials, one origin) */
export const appCors: RequestHandler = (req, res, next) => {
  if (req.path.startsWith(`${OIDC_INTERACTION_PATH}/`)) next();
  else openCors(req, res, next);
};

/**
 * Mounts the provider under <API prefix>/oidc. It must come before express.json() and express.urlencoded():
 * oidc-provider reads the raw request bodies itself.
 */
export function mountOidc(app: Express): void {
  app.use(OIDC_MOUNT_PATH, oidcLimiter(), requireActiveClient);
  app.use(OIDC_INTERACTION_PATH, createInteractionRouter());
  app.use(OIDC_MOUNT_PATH, providerHandler);
}
