import type { Server } from 'http';
import type { AddressInfo } from 'net';
import express, { type Express } from 'express';
import helmet from 'helmet';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env';
import { errorHandler } from '../../middleware/errorHandler';
import { appCors, mountOidc } from '../mountOidc';
import { OidcClientRepository } from '../OidcClientRepository';

export const REDIRECT_URI = 'https://cantari.exemplu.ro/cb';
export const CLIENT_ID = 'hub-1';
export const CLIENT_SECRET = 'plain-secret';

/** A tiny cookie jar that behaves like a browser: drops cleared cookies and sends a cookie only under its path */
export class Jar {
  readonly cookies = new Map<string, { value: string; path: string }>();
  take(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';').map((part) => part.trim());
      const [name, value] = pair.split('=');
      const attr = (key: string) => attrs.find((a) => a.toLowerCase().startsWith(`${key}=`))?.slice(key.length + 1);
      const expires = attr('expires');
      if (!value || (expires && new Date(expires).getTime() <= Date.now())) this.cookies.delete(name);
      else this.cookies.set(name, { value, path: attr('path') ?? '/' });
    }
  }
  header(url: string): string {
    const { pathname } = new URL(url);
    return [...this.cookies]
      .filter(([, { path }]) => path === '/' || pathname === path || pathname.startsWith(`${path}/`))
      .map(([name, { value }]) => `${name}=${value}`).join('; ');
  }
}

/**
 * Builds the app as index.ts does (helmet, cors, mountOidc, then the body parsers) on a random port; sets FRONTEND_URL
 * to it. `mountRoutes` adds regular routes after the body parsers, as index.ts does.
 */
export async function startOidcApp(mountRoutes?: (app: Express) => void): Promise<{ server: Server; base: string }> {
  const app = express();
  app.use(helmet());
  app.use(appCors);
  mountOidc(app);
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  mountRoutes?.(app);
  app.use(errorHandler);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.FRONTEND_URL = base;
  return { server, base };
}

/** Registers the one hub the tests talk to */
export function insertTestHub() {
  return new OidcClientRepository().insert({
    clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, redirectUris: [REDIRECT_URI], postLogoutRedirectUris: [],
    hubUrl: 'https://cantari.exemplu.ro', hubName: 'Cântări', createdBy: null,
  });
}

/** A church-app access token with the payload shape middleware/auth.ts expects (roles come live from the database) */
export function signToken(userId: number, email: string): string {
  return jwt.sign({ userId, email, roles: [], permissions: [] }, config.jwt.secret);
}

/** `cookiesFor` sends the cookies of another path (to test a forged uid with a real interaction cookie) */
export function postTo(base: string, path: string, jar: Jar | null, token?: string, cookiesFor = path) {
  const headers: Record<string, string> = {};
  if (jar) headers.Cookie = jar.header(`${base}${cookiesFor}`);
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${base}${path}`, { method: 'POST', headers, redirect: 'manual' });
}
