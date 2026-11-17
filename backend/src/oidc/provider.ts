import type Provider from 'oidc-provider';
import type { Configuration, KoaContextWithOIDC, interactionPolicy as InteractionPolicy } from 'oidc-provider';
import { config } from '../config/env';
import { publicUrlConfig } from '../config/publicUrl';
import { Logger } from '../utils/logger';
import { findOidcAccount } from './accounts';
import { renderError } from './errorPage';
import { loadProviderModule } from './loadProvider';
import { loadOidcKeys } from './oidcKeys';
import { PgAdapter } from './PgAdapter';

/** Under the API prefix, like every other route (restorePrefix puts it back when the proxy strips it) */
export const OIDC_MOUNT_PATH = `${config.server.apiPrefix}/oidc`;
export const OIDC_INTERACTION_PATH = `${OIDC_MOUNT_PATH}/interaction`;

const logger = new Logger('OidcProvider');

/**
 * The issuer is the public address of the install plus the mount path; in production the same origin serves the
 * frontend and `/api/v1`. OIDC_ISSUER is an optional override for local runs, where the frontend (port 3001) does
 * not proxy `/api/v1` and the API answers on its own port, e.g. OIDC_ISSUER=http://localhost:3010/api/v1/oidc.
 */
export function oidcIssuer(env: Record<string, string | undefined> = process.env): string {
  const override = (env.OIDC_ISSUER || '').trim().replace(/\/+$/, '');
  return override || `${publicUrlConfig().frontendUrl}${OIDC_MOUNT_PATH}`;
}

/**
 * No consent screen: the only client the adapter can return is the hub an administrator connected (first-party),
 * so the grant receives every scope and claim the request asks for (already limited to the supported ones).
 */
async function loadExistingGrant(ctx: KoaContextWithOIDC) {
  // Safe to skip consent: PgAdapter's Client find only ever returns the single active row of oidc_clients
  const { oidc } = ctx;
  const client = oidc.client!;
  const accountId = oidc.account!.accountId;
  const grantId = oidc.result?.consent?.grantId || oidc.session!.grantIdFor(client.clientId);
  let grant = grantId ? await oidc.provider.Grant.find(grantId) : undefined;
  if (!grant || grant.accountId !== accountId || grant.clientId !== client.clientId) {
    grant = new oidc.provider.Grant({ clientId: client.clientId, accountId });
  }
  const scopes = [...oidc.requestParamOIDCScopes].join(' ');
  if (scopes) grant.addOIDCScope(scopes);
  const claims = [...oidc.requestParamClaims];
  if (claims.length) grant.addOIDCClaims(claims);
  await grant.save();
  return grant;
}

/**
 * The provider keeps no login of its own: the login prompt fires on every authorization until the current
 * interaction carries a login result, so the hub always gets the person signed in to church-app now.
 */
function alwaysConfirmPolicy(policy: typeof InteractionPolicy) {
  const prompts = policy.base();
  prompts.get('login')!.checks.add(new policy.Check(
    'always_confirm',
    'Every authorization is confirmed with the current church-app session',
    'login_required',
    (ctx) => (ctx.oidc.result?.login ? policy.Check.NO_NEED_TO_PROMPT : policy.Check.REQUEST_PROMPT),
  ), 0);
  return prompts;
}

function configuration(
  keys: Awaited<ReturnType<typeof loadOidcKeys>>,
  policy: typeof InteractionPolicy,
): Configuration {
  return {
    adapter: PgAdapter,
    jwks: keys.jwks as Configuration['jwks'],
    cookies: { keys: keys.cookieKeys },
    // The only signing key is an EC P-256 key (oidcKeys.ts); the library default for clients is RS256
    clientDefaults: {
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'client_secret_basic',
      id_token_signed_response_alg: 'ES256',
    },
    features: {
      devInteractions: { enabled: false },
      revocation: { enabled: true },
      // The hub logs out on its own; no post-logout redirect URI is registered, so there is no logout endpoint
      rpInitiatedLogout: { enabled: false },
    },
    renderError,
    pkce: { required: () => true },
    responseTypes: ['code'],
    scopes: ['openid', 'profile', 'songs', 'offline_access'],
    claims: { openid: ['sub'], profile: ['name'], songs: ['songs'] },
    // The hub reads name and songs from the ID token (also on every refresh), not only from userinfo
    conformIdTokenClaims: false,
    ttl: { AccessToken: 300, IdToken: 300, RefreshToken: 2592000, Interaction: 600, Session: 600, Grant: 2592000 },
    rotateRefreshToken: true,
    issueRefreshToken: (_ctx, client, code) =>
      client.grantTypeAllowed('refresh_token') && code.scopes.has('offline_access'),
    interactions: {
      policy: alwaysConfirmPolicy(policy),
      url: (_ctx, interaction) => `${OIDC_INTERACTION_PATH}/${interaction.uid}`,
    },
    loadExistingGrant,
    // On refresh the token's issue time is passed, so "revoke sessions" in church-app ends the hub login too
    findAccount: (_ctx, sub, token) => findOidcAccount(sub, token?.iat),
  };
}

async function build(issuer: string): Promise<Provider> {
  const [mod, keys] = await Promise.all([loadProviderModule(), loadOidcKeys()]);
  const provider = new mod.default(issuer, configuration(keys, mod.interactionPolicy));
  // Behind the proxy: trust X-Forwarded-Proto/Host, so cookies are marked secure over HTTPS
  provider.proxy = true;
  provider.on('server_error', (_ctx, err) => logger.error('OIDC provider error', err));
  return provider;
}

let cached: { issuer: string; provider: Promise<Provider> } | null = null;

/** One provider per issuer: a new saved domain builds a new one, and the tokens of the old issuer stop working. */
export function getProvider(): Promise<Provider> {
  const issuer = oidcIssuer();
  if (!cached || cached.issuer !== issuer) {
    const entry = { issuer, provider: build(issuer) };
    entry.provider.catch(() => {
      if (cached === entry) cached = null;
    });
    cached = entry;
  }
  return cached.provider;
}
