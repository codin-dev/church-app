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

function limiter(kind: 'browser' | 'server'): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    max: kind === 'browser' ? BROWSER_LIMIT : SERVER_LIMIT,
    skip: req => oidcLimitFor(req.path) !== kind,
    handler: (_req, res) => {
      res.status(429).json({ error: 'Prea multe cereri. Încercați din nou peste un minut.' });
    },
  });
}

/** Browser requests per minute and IP: a whole congregation on the church Wi-Fi shares one address */
export const BROWSER_LIMIT = 60;
const SERVER_LIMIT = 600;

/**
 * Every OIDC route answers 404 until an administrator connects a hub; read per request, so disconnecting stops the
 * provider at once, existing tokens included.
 */
const requireActiveClient: RequestHandler = (_req, res, next) => {
  clients.hasActive().then((active) => {
    if (active) next();
    else res.status(404).json({ error: 'not_found' });
  }, next);
};

const callbacks = new WeakMap<Provider, ReturnType<Provider['callback']>>();

function providerHandler(req: Request, res: Response, next: NextFunction): void {
  // Koa uses the first forwarded host when proxy mode is enabled. Validate it before Koa builds URLs.
  const host = (req.get('X-Forwarded-Host') || req.get('Host'))?.split(',', 1)[0].trim();
  if (!host || !/^(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::[0-9]+)?$/i.test(host)) {
    res.status(400).json({ error: 'Adresa serverului este invalidă.' });
    return;
  }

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
  // Exactly one counter applies per request. Both run before the client lookup and authentication.
  app.use(OIDC_MOUNT_PATH, limiter('browser'), limiter('server'), requireActiveClient);
  app.use(OIDC_INTERACTION_PATH, createInteractionRouter());
  app.use(OIDC_MOUNT_PATH, providerHandler);
}
