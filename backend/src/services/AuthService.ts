import { db, inTransaction, joinTransaction } from '../access/transaction';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { UserRepository } from '../repositories/UserRepository';
import { config } from '../config/env';
import { UnauthorizedError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { notifyLogin } from './notifications/login';
import { EmailService } from './EmailService';
import { pool } from '../config/database';
import { invalidateAccess } from '../access/accessCache';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { leaderRolePendingFor, roleNoteFor, setPasswordAndGrantPendingRole } from './TemporaryPassword';
import { revokeOidcForAccount } from '../oidc/PgAdapter';
import type { ServantActor } from './ServantLeadership';

/** password_reset_tokens.token holds this hash; the link in the email carries the token itself */
const hashResetToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');

const logger = new Logger('AuthService');

// One answer for an unknown login and a wrong password, so the sign-in page does not tell who has an account
const WRONG_LOGIN = 'Email/telefon sau parolă incorectă';
// Compared against when the login is unknown, so that answer takes as long as a wrong password
let dummyPasswordHash: Promise<string> | null = null;
const dummyHash = () => (dummyPasswordHash ??= bcrypt.hash('no-such-account', 10));

interface RefreshTokenMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export class AuthService {
  private userRepository: UserRepository;
  private emailService: EmailService;

  constructor() {
    this.userRepository = new UserRepository();
    this.emailService = new EmailService();
  }

  /**
   * Hash refresh token using SHA-256 (never store plain tokens in DB)
   */
  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Store refresh token in database
   */
  private async storeRefreshToken(
    userId: number,
    token: string,
    metadata?: RefreshTokenMetadata
  ): Promise<number> {
    const tokenHash = this.hashToken(token);
    const decoded = jwt.decode(token) as { exp: number };
    const expiresAt = new Date(decoded.exp * 1000);

    const result = await db().query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [userId, tokenHash, expiresAt, metadata?.ipAddress, metadata?.userAgent]
    );

    return result.rows[0].id;
  }

  /**
   * Validate refresh token and check for breaches
   */
  private async validateRefreshToken(token: string): Promise<{
    valid: boolean;
    tokenId?: number;
    userId?: number;
    breachDetected?: boolean;
  }> {
    const tokenHash = this.hashToken(token);

    const result = await pool.query(
      `SELECT id, user_id, used_at, revoked_at, expires_at
       FROM refresh_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      return { valid: false };
    }

    const tokenData = result.rows[0];

    // Check if token was revoked
    if (tokenData.revoked_at) {
      logger.warn('Revoked refresh token used', { tokenId: tokenData.id });
      return { valid: false, breachDetected: true };
    }

    // Check if token is expired
    if (new Date() > new Date(tokenData.expires_at)) {
      return { valid: false };
    }

    // Check if token was already used (BREACH DETECTION)
    if (tokenData.used_at) {
      logger.warn(`Refresh token reuse detected - possible breach! Token ID: ${tokenData.id}, User ID: ${tokenData.user_id}`);

      // Revoke all tokens for this user
      await this.revokeAllUserTokens(tokenData.user_id, 'Token reuse detected');

      return { valid: false, breachDetected: true, userId: tokenData.user_id };
    }

    return {
      valid: true,
      tokenId: tokenData.id,
      userId: tokenData.user_id,
    };
  }

  /**
   * Revoke all refresh tokens for a user (used in breach detection)
   */
  async revokeAllUserTokens(userId: number, reason: string): Promise<void> {
    await pool.query(
      `UPDATE refresh_tokens
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId]
    );

    // The hub login of this person ends with the church-app sessions
    await revokeOidcForAccount(userId);

    logger.warn('All refresh tokens revoked for user', { userId, reason });
  }

  /**
   * Ends every session of the account: its refresh tokens are revoked and access tokens issued before now are
   * refused (`authenticate` checks `sessions_revoked_at`). With `keepThisDevice` the time is cut to the whole
   * second, so the tokens issued right after it for the device that asked are accepted (a token's issue time is
   * in whole seconds).
   */
  private async endAllSessions(userId: number, reason: string, keepThisDevice = false): Promise<void> {
    await this.revokeAllUserTokens(userId, reason);
    await pool.query(
      keepThisDevice
        ? `UPDATE users SET sessions_revoked_at = date_trunc('second', NOW()) WHERE id = $1`
        : 'UPDATE users SET sessions_revoked_at = NOW() WHERE id = $1',
      [userId]
    );
    invalidateAccess(userId);
  }

  /** Signing out ends the session of this refresh token on the server, not only in the browser */
  async logout(refreshToken: string): Promise<void> {
    await pool.query(
      'UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = $1 AND revoked_at IS NULL',
      [this.hashToken(refreshToken)]
    );
  }

  /**
   * Normalize phone number - add +40 if no country code present
   */
  private normalizePhoneNumber(phone: string): string {
    // Remove spaces, dashes, parentheses
    let normalized = phone.replace(/[\s\-()]/g, '');

    // If starts with 0 and has 10 digits (Romanian format 07xxxxxxxx)
    if (/^0\d{9}$/.test(normalized)) {
      normalized = '+4' + normalized; // 07... becomes +407...
    }
    // If starts with 7 and has 9 digits (missing leading 0)
    else if (/^7\d{8}$/.test(normalized)) {
      normalized = '+40' + normalized; // 7... becomes +407...
    }
    // If doesn't have country code and starts with 4 (missing +)
    else if (/^4\d{10}$/.test(normalized)) {
      normalized = '+' + normalized; // 407... becomes +407...
    }

    return normalized;
  }

  async login(emailOrPhone: string, password: string, metadata?: RefreshTokenMetadata) {
    // Normalize phone number if it looks like a phone
    let identifier = emailOrPhone.trim();
    if (/^[\d+\s()-]+$/.test(identifier)) {
      identifier = this.normalizePhoneNumber(identifier);
    }

    // Try to find user by email OR phone number
    const user = await this.userRepository.findByEmailOrPhone(identifier);

    if (user && 'shared' in user) {
      // Say why only to someone who knows one of those passwords, so the message does not
      // tell strangers that a number is shared by a family.
      for (const account of user.shared) {
        if (await bcrypt.compare(password, account.password)) {
          throw new UnauthorizedError(
            'Acest număr de telefon este folosit de mai multe conturi. Autentifică-te cu adresa de email sau contactează secretarul bisericii.'
          );
        }
      }
      throw new UnauthorizedError(WRONG_LOGIN);
    }

    if (!user) {
      await bcrypt.compare(password, await dummyHash());
      throw new UnauthorizedError(WRONG_LOGIN);
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedError(WRONG_LOGIN);
    }

    // Only after the password, so the state of an account is not shown to strangers.
    if (user.approval_status === 'pending') {
      throw new UnauthorizedError('Contul tău așteaptă aprobarea secretarului bisericii.');
    }
    if (!user.is_active) {
      throw new UnauthorizedError('Contul este inactiv. Contactați administratorul.');
    }

    const { roles, permissions } = await this.userRepository
      .getUserRolesAndPermissions(user.id);

    const accessToken = this.generateAccessToken(
      user.id,
      user.email,
      roles,
      permissions
    );
    const refreshToken = this.generateRefreshToken(user.id);

    // Store refresh token in database
    await inTransaction(async () => {
      await this.storeRefreshToken(user.id, refreshToken, metadata);
      await this.userRepository.touchLastLogin(user.id);
      await notifyLogin(user.id);
    });

    logger.info('User logged in successfully', { userId: user.id });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        roles,
        permissions,
      },
    };
  }

  async refreshAccessToken(refreshToken: string, metadata?: RefreshTokenMetadata) {
    try {
      // Verify JWT signature and expiry
      const decoded = jwt.verify(
        refreshToken,
        config.jwt.refreshSecret
      ) as { userId: number };

      // Validate refresh token in database and check for breaches
      const validation = await this.validateRefreshToken(refreshToken);

      if (!validation.valid) {
        if (validation.breachDetected) {
          throw new UnauthorizedError(
            'Token de securitate detectat ca fiind compromis. Toate sesiunile au fost revocate. Vă rugăm să vă autentificați din nou.'
          );
        }
        throw new UnauthorizedError('Token de refresh invalid sau expirat');
      }

      const user = await this.userRepository.findById(decoded.userId);

      if (!user || !user.is_active) {
        throw new UnauthorizedError('Token invalid');
      }

      const { roles, permissions } = await this.userRepository
        .getUserRolesAndPermissions(user.id);

      // Generate NEW access token
      const newAccessToken = this.generateAccessToken(
        user.id,
        user.email,
        roles,
        permissions
      );

      // Generate NEW refresh token (ROLLING TOKEN)
      const newRefreshToken = this.generateRefreshToken(user.id);

      // Store new refresh token in database
      const newTokenId = await this.storeRefreshToken(
        user.id,
        newRefreshToken,
        metadata
      );

      // Mark old token as used and link to new token
      await pool.query(
        `UPDATE refresh_tokens
         SET used_at = CURRENT_TIMESTAMP,
             replaced_by_token_id = $1
         WHERE id = $2`,
        [newTokenId, validation.tokenId]
      );

      logger.info('Token refreshed successfully', {
        userId: user.id,
        oldTokenId: validation.tokenId,
        newTokenId,
      });

      return {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken, // Return NEW refresh token
      };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      logger.error('Token refresh failed', error as Error);
      throw new UnauthorizedError('Token de refresh invalid sau expirat');
    }
  }

  private generateAccessToken(
    userId: number,
    email: string,
    roles: string[],
    permissions: string[]
  ): string {
    return jwt.sign(
      { userId, email, roles, permissions },
      config.jwt.secret,
      { expiresIn: config.jwt.accessExpiry as jwt.SignOptions['expiresIn'] }
    );
  }

  private generateRefreshToken(userId: number): string {
    return jwt.sign(
      { userId },
      config.jwt.refreshSecret,
      // A unique id keeps two tokens minted in the same second from being identical (token_hash is unique)
      { expiresIn: config.jwt.refreshExpiry as jwt.SignOptions['expiresIn'], jwtid: crypto.randomUUID() }
    );
  }

  /** Whether `password` is the account's current password (re-entered before a sensitive action) */
  async passwordMatches(userId: number, password: string): Promise<boolean> {
    const user = await this.userRepository.findById(userId);
    return Boolean(user && await bcrypt.compare(password, user.password));
  }

  async changePassword(
    userId: number,
    oldPassword: string,
    newPassword: string,
    metadata?: RefreshTokenMetadata
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const user = await this.userRepository.findById(userId);

    if (!user) {
      throw new UnauthorizedError('Utilizator negăsit');
    }

    const isPasswordValid = await bcrypt.compare(oldPassword, user.password);

    if (!isPasswordValid) {
      throw new ValidationError('Parola actuală este incorectă');
    }

    // Validate new password strength
    if (newPassword.length < 8) {
      throw new ValidationError('Parola nouă trebuie să aibă minim 8 caractere');
    }
    if (!/[A-Z]/.test(newPassword)) {
      throw new ValidationError('Parola trebuie să conțină cel puțin o literă mare');
    }
    if (!/[0-9]/.test(newPassword)) {
      throw new ValidationError('Parola trebuie să conțină cel puțin o cifră');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await setPasswordAndGrantPendingRole(userId, hashedPassword, async () => {
      const memberResult = await db().query(
        'SELECT full_name FROM members WHERE id = $1',
        [user.member_id]
      );
      await this.emailService.sendPasswordChangedEmail(
        user.email,
        memberResult.rows[0]?.full_name || 'Utilizator'
      );
    });

    // Whoever else holds a session (a lost phone, a stolen token) is signed out; this device gets new tokens
    await this.endAllSessions(userId, 'Password changed', true);
    const { roles, permissions } = await this.userRepository.getUserRolesAndPermissions(userId);
    const accessToken = this.generateAccessToken(userId, user.email, roles, permissions);
    const refreshToken = this.generateRefreshToken(userId);
    await this.storeRefreshToken(userId, refreshToken, metadata);

    logger.info('Password changed successfully', { userId });

    return { accessToken, refreshToken };
  }

  /** An invitation is the same link, valid longer and worded as an invitation to choose a password. */
  async requestPasswordReset(email: string, options: { invitation?: boolean } = {}): Promise<void> {
    const invitation = options.invitation ?? false;
    const validForHours = invitation ? 7 * 24 : 1;
    // Always return success to prevent email enumeration
    const user = await this.userRepository.findByEmail(email);

    if (!user) {
      logger.info('Password reset requested for non-existent email', { email });
      return; // Silent fail for security
    }

    // Generate secure random token
    const resetToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + validForHours * 60 * 60 * 1000);

    return joinTransaction(async () => {
      // Only the hash is stored, so reading the database or a backup does not give a usable link
      await db().query(
        `INSERT INTO password_reset_tokens (user_id, token, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, hashResetToken(resetToken), expiresAt]
      );

      // Get member name for personalized email
      const memberResult = await db().query(
        `SELECT COALESCE(m.full_name, u.display_name) AS full_name
         FROM users u LEFT JOIN members m ON m.id = u.member_id WHERE u.id = $1`,
        [user.id]
      );
      const memberName = memberResult.rows[0]?.full_name || 'Utilizator';

      // Send reset email
      try {
        await this.emailService.sendPasswordResetEmail(email, resetToken, memberName, { invitation, validForHours });
        logger.info('Password reset email queued');
      } catch (err) {
        logger.error('Failed to queue password reset email');
        throw new Error('Eroare la trimiterea email-ului de resetare');
      }
    });

  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    // Validate new password strength before the token is spent
    if (newPassword.length < 8) {
      throw new ValidationError('Parola trebuie să aibă minim 8 caractere');
    }
    if (!/[A-Z]/.test(newPassword)) {
      throw new ValidationError('Parola trebuie să conțină cel puțin o literă mare');
    }
    if (!/[0-9]/.test(newPassword)) {
      throw new ValidationError('Parola trebuie să conțină cel puțin o cifră');
    }

    const tokenHash = hashResetToken(token);
    const now = new Date();
    // Only a valid, unused token can be spent, even when two requests arrive together.
    const spent = await pool.query(
      `UPDATE password_reset_tokens
       SET used = true, used_at = CURRENT_TIMESTAMP
       WHERE token = $1 AND used = false AND expires_at > $2
       RETURNING user_id`,
      [tokenHash, now]
    );

    if (spent.rows.length === 0) {
      const { rows: [link] } = await pool.query<{ expired: boolean }>(
        'SELECT expires_at <= $2 AS expired FROM password_reset_tokens WHERE token = $1',
        [tokenHash, now]
      );
      if (!link) {
        throw new ValidationError('Linkul de resetare este invalid. Solicită un link nou.');
      }
      if (link.expired) {
        throw new ValidationError('Linkul de resetare a expirat. Solicită un link nou.');
      }
      throw new ValidationError('Linkul de resetare a fost deja folosit. Solicită un link nou.');
    }

    const tokenData = spent.rows[0];
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await setPasswordAndGrantPendingRole(tokenData.user_id, hashedPassword);
    // A reset is how someone takes their account back: every session ends
    await this.endAllSessions(tokenData.user_id, 'Password reset');

    logger.info('Password reset successfully', { userId: tokenData.user_id });
  }

  async createAccountForMember(
    memberId: number,
    email: string,
    actor: ServantActor
  ): Promise<{ email: string; temporaryPassword: string; roleNote: string | null }> {
    const existingUser = await this.userRepository.findByEmail(email);

    if (existingUser || await this.userRepository.findByMemberId(memberId)) {
      throw new ValidationError('Utilizatorul are deja un cont creat');
    }

    // Temporary password from a cryptographic source: 16 characters, easy to read out loud
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const temporaryPassword = Array.from({ length: 16 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');

    const hashedPassword = await bcrypt.hash(temporaryPassword, 10);
    let status = { pending: false, leads: false };
    await inTransaction(async client => {
      // The Pastor role of a leading member waits for the password change: whoever creates the account reads out
      // the temporary password, so only an actor who may manage leaders leaves the role pending
      status = await leaderRolePendingFor(client, actor, memberId);
      const leaderRolePending = status.pending;
      const user = await this.userRepository.create(email, hashedPassword, memberId, client, { leaderRolePending });
      await new AccessAuditRepository().insert(client, {
        actorUserId: actor.id, action: 'account_created', targetUserId: user.id,
        details: { memberId, temporaryPassword: true, leaderRolePending },
      });
      const member = await client.query('SELECT full_name FROM members WHERE id = $1', [memberId]);
      await this.emailService.sendAccountWelcomeEmail(email, member.rows[0]?.full_name || 'Utilizator');
    });
    logger.info('Account created for member', { memberId });

    return {
      email,
      temporaryPassword,
      roleNote: await roleNoteFor(status),
    };
  }

  async withdrawConsent(userId: number): Promise<void> {
    const user = await this.userRepository.findById(userId);

    if (!user) {
      throw new ValidationError('Utilizator negăsit');
    }

    // Mark consent as withdrawn and deactivate account
    await pool.query(
      `UPDATE users SET
        gdpr_consent_withdrawn = true,
        gdpr_consent_withdrawn_at = CURRENT_TIMESTAMP,
        is_active = false
       WHERE id = $1`,
      [userId]
    );

    logger.info('GDPR consent withdrawn, account deactivated', { userId });
  }

  async getConsentStatus(userId: number): Promise<{
    consentGiven: boolean;
    consentDate: Date | null;
    consentWithdrawn: boolean;
    privacyPolicyVersion: string | null;
    termsVersion: string | null;
  }> {
    const result = await pool.query(
      `SELECT gdpr_consent_given, gdpr_consent_date, gdpr_consent_withdrawn,
              privacy_policy_version, terms_version
       FROM users WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      throw new ValidationError('Utilizator negăsit');
    }

    const row = result.rows[0];

    return {
      consentGiven: row.gdpr_consent_given || false,
      consentDate: row.gdpr_consent_date,
      consentWithdrawn: row.gdpr_consent_withdrawn || false,
      privacyPolicyVersion: row.privacy_policy_version,
      termsVersion: row.terms_version,
    };
  }
}
