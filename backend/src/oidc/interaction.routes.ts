import cors from 'cors';
import express, { NextFunction, Request, Response, Router } from 'express';
import type Provider from 'oidc-provider';
import { frontendOrigin } from '../config/publicUrl';
import { authenticate } from '../middleware/auth';
import { AuthenticatedRequest } from '../types';
import { getProvider } from './provider';

export const INTERACTION_EXPIRED = 'Cererea de conectare a expirat. Deschide din nou biblioteca de cântări.';
const ABORTED = 'Conectarea a fost anulată.';

/** The interaction is gone: expired, never started in this browser, already finished or for another uid */
class InteractionGone extends Error {}

type Params = { uid: string };

/** Loads the pending interaction of this browser (its cookie) and checks it is the one in the URL */
async function pendingInteraction(provider: Provider, req: Request<Params>, res: Response) {
  let details;
  try {
    details = await provider.interactionDetails(req, res);
  } catch (err) {
    // oidc-provider's errors are not importable here (ESM-only), so they are recognised by name
    if ((err as Error)?.name === 'SessionNotFound') throw new InteractionGone();
    throw err;
  }
  if (details.uid !== req.params.uid || details.result) throw new InteractionGone();
  return details;
}

/**
 * The provider keeps no login of its own: a provider session left in this browser (an earlier confirm, maybe by
 * someone else) is ended and detached from the interaction, so the resume starts a fresh session for the person
 * confirming now instead of oidc-provider's account-switch logout page. Hub tokens with offline_access are not touched.
 */
async function detachProviderSession(provider: Provider, details: Awaited<ReturnType<Provider['interactionDetails']>>) {
  const sessionUid = details.session?.uid;
  if (!sessionUid) return;
  const session = await provider.Session.findByUid(sessionUid);
  if (session) await session.destroy();
  delete details.session;
  await details.save(details.exp - Math.floor(Date.now() / 1000));
}

function respondWithError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof InteractionGone || (err as Error)?.name === 'SessionNotFound') {
    res.status(410).json({ error: INTERACTION_EXPIRED });
    return;
  }
  next(err);
}

/** The login step of the provider: the browser lands on the frontend, which confirms with the church-app session */
export function createInteractionRouter(): Router {
  const router = Router();
  // Same-origin in production. When the frontend runs on another origin (local development) the browser sends the
  // interaction cookie only to this one origin, never a wildcard
  router.use(cors((_req, callback) => callback(null, {
    origin: frontendOrigin(),
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  })));
  // Mounted before the global body parsers, so this router parses its own JSON
  router.use(express.json());

  router.get('/:uid', (req: Request<Params>, res: Response) => {
    if (!/^[A-Za-z0-9_-]+$/.test(req.params.uid)) {
      res.status(400).json({ error: INTERACTION_EXPIRED });
      return;
    }
    res.redirect(303, `${frontendOrigin()}/oidc/continue/${encodeURIComponent(req.params.uid)}`);
  });

  router.post('/:uid/confirm', authenticate, async (req: Request<Params>, res: Response, next: NextFunction) => {
    try {
      const provider = await getProvider();
      await detachProviderSession(provider, await pendingInteraction(provider, req, res));
      const accountId = String((req as unknown as AuthenticatedRequest).user!.id);
      // `consent: {}` resolves a consent prompt the hub requested (prompt=consent keeps offline_access);
      // the grant itself is built by loadExistingGrant, with no consent screen (first-party hub)
      const redirectTo = await provider.interactionResult(
        req, res, { login: { accountId }, consent: {} }, { mergeWithLastSubmission: false });
      res.json({ redirectTo });
    } catch (err) {
      respondWithError(err, res, next);
    }
  });

  router.post('/:uid/abort', async (req: Request<Params>, res: Response, next: NextFunction) => {
    try {
      const provider = await getProvider();
      await pendingInteraction(provider, req, res);
      const redirectTo = await provider.interactionResult(
        req, res, { error: 'access_denied', error_description: ABORTED }, { mergeWithLastSubmission: false });
      res.json({ redirectTo });
    } catch (err) {
      respondWithError(err, res, next);
    }
  });

  return router;
}
