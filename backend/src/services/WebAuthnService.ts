import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  VerifiedRegistrationResponse,
  VerifiedAuthenticationResponse,
} from '@simplewebauthn/server';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
  AuthenticatorTransportFuture,
} from '@simplewebauthn/server';
import { pool } from '../config/database';
import { Logger } from '../utils/logger';
import { ValidationError, UnauthorizedError } from '../utils/errors';
import { CacheService } from './cache/CacheService';
import { CacheProviderFactory } from './cache/CacheProviderFactory';
import { SettingsService } from './SettingsService';
import { publicUrlConfig } from '../config/publicUrl';

const logger = new Logger('WebAuthnService');

const FALLBACK_RP_NAME = 'Portalul bisericii';

// WebAuthn configuration interface
export interface WebAuthnConfig {
  enabled: boolean;
  platformAuthenticators: boolean; // Touch ID, Face ID, Windows Hello
  hybridAuthenticators: boolean; // QR + phone
  conditionalUI: boolean; // Autofill support
  firstLoginPrompt: boolean; // Show modal after first login
  userVerification: 'required' | 'preferred' | 'discouraged';
}

interface WebAuthnCredential {
  id: number;
  userId: number;
  credentialId: string;
  publicKey: Buffer;
  counter: number;
  transports?: AuthenticatorTransportFuture[];
  deviceName?: string;
  lastUsedAt?: Date;
  aaguid?: string;
  backupEligible: boolean;
  backupState: boolean;
  createdAt: Date;
}

export class WebAuthnService {
  private configCache: CacheService<WebAuthnConfig>;

  // Relying Party configuration
  // Read on every use: the setup wizard can change the public address while the server runs
  private get rpID(): string {
    return publicUrlConfig().rpId;
  }
  private get origin(): string {
    return publicUrlConfig().origin;
  }

  constructor() {
    // Initialize cache for config (5 minutes TTL)
    const cacheProvider = CacheProviderFactory.getProvider();
    this.configCache = new CacheService<WebAuthnConfig>({
      ttl: 5 * 60 * 1000,
      name: 'webauthn_config',
      provider: cacheProvider,
    });

    logger.info('WebAuthn Service initialized', {
      rpID: this.rpID,
      origin: this.origin,
    });
  }

  /** The church name shown by the authenticator prompt, read from settings on every ceremony. */
  private async relyingPartyName(): Promise<string> {
    try {
      const { name } = await new SettingsService().getChurchIdentity();
      return name.trim() || FALLBACK_RP_NAME;
    } catch {
      return FALLBACK_RP_NAME;
    }
  }

  /**
   * Load WebAuthn configuration from church_settings
   */
  async getConfig(): Promise<WebAuthnConfig> {
    return this.configCache.getOrSet('config', async () => {
      const result = await pool.query(
        `SELECT setting_key, setting_value FROM church_settings
         WHERE setting_key LIKE 'webauthn_%'`
      );

      const settings: Record<string, string> = {};
      result.rows.forEach((row) => {
        settings[row.setting_key] = row.setting_value;
      });

      return {
        enabled: settings.webauthn_enabled === 'true',
        platformAuthenticators: settings.webauthn_platform_authenticators === 'true',
        hybridAuthenticators: settings.webauthn_hybrid_authenticators === 'true',
        conditionalUI: settings.webauthn_conditional_ui === 'true',
        firstLoginPrompt: settings.webauthn_first_login_prompt === 'true',
        userVerification: (settings.webauthn_require_user_verification as any) || 'preferred',
      };
    });
  }

  /**
   * Invalidate config cache (call after settings update)
   */
  async invalidateConfigCache(): Promise<void> {
    await this.configCache.invalidateAll();
    logger.info('WebAuthn config cache invalidated');
  }

  /**
   * Generate registration options for enrolling a new passkey
   */
  async generateRegistrationOptions(
    userId: number,
    userName: string,
    userDisplayName: string
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const webauthnConfig = await this.getConfig();

    if (!webauthnConfig.enabled) {
      throw new ValidationError('WebAuthn este dezactivat');
    }

    // Get existing credentials to exclude (prevent duplicate enrollment)
    const existingCredentials = await this.listCredentials(userId);

    // Determine authenticator attachment based on config
    let authenticatorAttachment: 'platform' | 'cross-platform' | undefined;
    if (webauthnConfig.platformAuthenticators && !webauthnConfig.hybridAuthenticators) {
      authenticatorAttachment = 'platform';
    } else if (!webauthnConfig.platformAuthenticators && webauthnConfig.hybridAuthenticators) {
      authenticatorAttachment = 'cross-platform';
    }
    // If both enabled, leave undefined (user chooses)

    const options = await generateRegistrationOptions({
      rpName: await this.relyingPartyName(),
      rpID: this.rpID,
      // UTF-8 bytes of the id: the same user handle v9 produced from the string, so
      // existing discoverable passkeys keep resolving to the right user
      userID: new TextEncoder().encode(userId.toString()),
      userName,
      userDisplayName,
      // Timeout 5 minutes
      timeout: 5 * 60 * 1000,
      attestationType: 'none', // Don't require attestation (privacy-friendly)
      // Exclude already registered credentials
      // Stored credential ids are already base64url strings, which v13 expects
      excludeCredentials: existingCredentials.map((cred) => ({
        id: cred.credentialId,
        transports: cred.transports,
      })),
      authenticatorSelection: {
        authenticatorAttachment,
        residentKey: webauthnConfig.conditionalUI ? 'preferred' : 'discouraged',
        userVerification: webauthnConfig.userVerification,
      },
      // Support RS256 and ES256 algorithms
      supportedAlgorithmIDs: [-7, -257], // ES256, RS256
    });

    // Store challenge in database (5 minute expiry)
    await pool.query(
      `INSERT INTO webauthn_challenges (user_id, challenge, type, expires_at)
       VALUES ($1, $2, 'registration', CURRENT_TIMESTAMP + INTERVAL '5 minutes')`,
      [userId, options.challenge]
    );

    logger.info('Registration options generated', { userId, userName });

    return options;
  }

  /**
   * Verify registration response and store credential
   */
  async verifyRegistration(
    userId: number,
    response: RegistrationResponseJSON,
    deviceName?: string
  ): Promise<{ verified: boolean; credentialId: string }> {
    const webauthnConfig = await this.getConfig();

    if (!webauthnConfig.enabled) {
      throw new ValidationError('WebAuthn este dezactivat');
    }

    // Retrieve and validate challenge
    const challengeResult = await pool.query(
      `SELECT id, challenge, expires_at, used
       FROM webauthn_challenges
       WHERE user_id = $1 AND type = 'registration'
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    );

    if (challengeResult.rows.length === 0) {
      throw new ValidationError('Challenge invalid sau expirat');
    }

    const challengeData = challengeResult.rows[0];

    if (challengeData.used) {
      throw new ValidationError('Challenge deja folosit');
    }

    if (new Date() > new Date(challengeData.expires_at)) {
      throw new ValidationError('Challenge expirat');
    }

    const expectedChallenge = challengeData.challenge;

    // Verify registration response
    let verification: VerifiedRegistrationResponse;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        requireUserVerification: webauthnConfig.userVerification === 'required',
      });
    } catch (error) {
      logger.error('Registration verification failed', error as Error);
      throw new ValidationError('Verificare credential eșuată');
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw new ValidationError('Credential invalid');
    }

    const { credential, aaguid, credentialBackedUp, credentialDeviceType } = verification.registrationInfo;
    const credentialID = credential.id; // base64url string

    // Store credential in database
    await pool.query(
      `INSERT INTO webauthn_credentials
       (user_id, credential_id, public_key, counter, transports, device_name, aaguid, backup_eligible, backup_state)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        userId,
        credentialID,
        Buffer.from(credential.publicKey),
        credential.counter,
        response.response.transports || [],
        deviceName || 'Unnamed Device',
        aaguid,
        credentialDeviceType === 'multiDevice',
        credentialBackedUp,
      ]
    );

    // Mark challenge as used
    await pool.query(`UPDATE webauthn_challenges SET used = true WHERE id = $1`, [challengeData.id]);

    logger.info('Passkey registered successfully', {
      userId,
      credentialId: credentialID,
      deviceName,
    });

    return {
      verified: true,
      credentialId: credentialID,
    };
  }

  /**
   * Generate authentication options for login
   */
  async generateAuthenticationOptions(
    userEmail?: string,
    allowConditionalUI = false
  ): Promise<PublicKeyCredentialRequestOptionsJSON> {
    const webauthnConfig = await this.getConfig();

    if (!webauthnConfig.enabled) {
      throw new ValidationError('WebAuthn este dezactivat');
    }

    if (allowConditionalUI && !webauthnConfig.conditionalUI) {
      throw new ValidationError('Conditional UI este dezactivat');
    }

    // If email provided, get user's credentials
    let userId: number | undefined;
    let allowCredentials;

    if (userEmail) {
      const userResult = await pool.query(`SELECT id FROM users WHERE email = $1 AND is_active = true`, [userEmail]);

      if (userResult.rows.length > 0) {
        const foundUserId = userResult.rows[0].id;
        userId = foundUserId;
        const credentials = await this.listCredentials(foundUserId);

        if (credentials.length > 0) {
          allowCredentials = credentials.map((cred) => ({
            id: cred.credentialId,
            transports: cred.transports,
          }));
        }
      }
    }

    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      timeout: 5 * 60 * 1000,
      allowCredentials: allowCredentials && allowCredentials.length > 0 ? allowCredentials : undefined,
      userVerification: webauthnConfig.userVerification,
    });

    // Store challenge
    await pool.query(
      `INSERT INTO webauthn_challenges (user_id, challenge, type, expires_at)
       VALUES ($1, $2, 'authentication', CURRENT_TIMESTAMP + INTERVAL '5 minutes')`,
      [userId || null, options.challenge]
    );

    logger.info('Authentication options generated', { userEmail, userId, allowConditionalUI });

    return options;
  }

  /**
   * Verify authentication response and return user ID
   */
  async verifyAuthentication(
    response: AuthenticationResponseJSON
  ): Promise<{ verified: boolean; userId: number; credentialId: string }> {
    const webauthnConfig = await this.getConfig();

    if (!webauthnConfig.enabled) {
      throw new UnauthorizedError('WebAuthn este dezactivat');
    }

    // Find credential by ID
    const credentialResult = await pool.query(
      `SELECT id, user_id, credential_id, public_key, counter, transports
       FROM webauthn_credentials
       WHERE credential_id = $1`,
      [Buffer.from(response.id, 'base64url').toString('base64url')]
    );

    if (credentialResult.rows.length === 0) {
      throw new UnauthorizedError('Credential negăsit');
    }

    const credential = credentialResult.rows[0];

    // The challenge this browser signed, spent here in one statement: it must be one the server issued for a
    // sign-in, unused and unexpired. (The latest challenge of anyone was used before, so concurrent sign-ins
    // broke each other.) A failed check below leaves it spent, so it never works twice.
    const expectedChallenge = await this.spendAuthenticationChallenge(response);

    // Verify authentication response
    let verification: VerifiedAuthenticationResponse;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        credential: {
          id: credential.credential_id,
          publicKey: new Uint8Array(credential.public_key),
          counter: parseInt(credential.counter),
          transports: credential.transports || undefined,
        },
        requireUserVerification: webauthnConfig.userVerification === 'required',
      });
    } catch (error) {
      logger.error('Authentication verification failed', error as Error);
      throw new UnauthorizedError('Verificare autentificare eșuată');
    }

    if (!verification.verified) {
      throw new UnauthorizedError('Autentificare invalidă');
    }

    // Update counter and last used timestamp
    await pool.query(
      `UPDATE webauthn_credentials
       SET counter = $1, last_used_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [verification.authenticationInfo.newCounter, credential.id]
    );

    logger.info('Authentication successful', {
      userId: credential.user_id,
      credentialId: credential.credential_id,
    });

    return {
      verified: true,
      userId: credential.user_id,
      credentialId: credential.credential_id,
    };
  }

  /** The challenge inside the signed client data, marked used; refused when the server did not issue it for a sign-in */
  private async spendAuthenticationChallenge(response: AuthenticationResponseJSON): Promise<string> {
    let challenge: unknown;
    try {
      challenge = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString('utf8')).challenge;
    } catch {
      challenge = undefined;
    }
    if (typeof challenge !== 'string' || challenge === '') throw new UnauthorizedError('Challenge invalid');

    const spent = await pool.query(
      `UPDATE webauthn_challenges SET used = true
       WHERE challenge = $1 AND type = 'authentication' AND used = false AND expires_at > CURRENT_TIMESTAMP
       RETURNING challenge`,
      [challenge]
    );
    if (spent.rows.length === 0) throw new UnauthorizedError('Challenge invalid, expirat sau deja folosit');
    return spent.rows[0].challenge;
  }

  /**
   * List all credentials for a user
   */
  async listCredentials(userId: number): Promise<WebAuthnCredential[]> {
    const result = await pool.query(
      `SELECT id, user_id, credential_id, public_key, counter, transports,
              device_name, last_used_at, aaguid, backup_eligible, backup_state, created_at
       FROM webauthn_credentials
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    return result.rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      credentialId: row.credential_id,
      publicKey: row.public_key,
      counter: parseInt(row.counter),
      transports: row.transports,
      deviceName: row.device_name,
      lastUsedAt: row.last_used_at,
      aaguid: row.aaguid,
      backupEligible: row.backup_eligible,
      backupState: row.backup_state,
      createdAt: row.created_at,
    }));
  }

  /**
   * Delete a credential
   */
  async deleteCredential(userId: number, credentialId: number): Promise<void> {
    const result = await pool.query(
      `DELETE FROM webauthn_credentials
       WHERE id = $1 AND user_id = $2`,
      [credentialId, userId]
    );

    if (result.rowCount === 0) {
      throw new ValidationError('Credential negăsit');
    }

    logger.info('Credential deleted', { userId, credentialId });
  }

  /**
   * Rename a credential (device)
   */
  async renameCredential(userId: number, credentialId: number, deviceName: string): Promise<void> {
    const result = await pool.query(
      `UPDATE webauthn_credentials
       SET device_name = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND user_id = $3`,
      [deviceName, credentialId, userId]
    );

    if (result.rowCount === 0) {
      throw new ValidationError('Credential negăsit');
    }

    logger.info('Credential renamed', { userId, credentialId, deviceName });
  }

  /**
   * Cleanup expired challenges (can be called periodically via cron)
   */
  async cleanupExpiredChallenges(): Promise<number> {
    const result = await pool.query(`SELECT cleanup_expired_webauthn_challenges()`);
    const deletedCount = result.rows[0].cleanup_expired_webauthn_challenges;

    logger.info('Cleaned up expired WebAuthn challenges', { deletedCount });
    return deletedCount;
  }
}
