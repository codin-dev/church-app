import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { UserRepository } from '../repositories/UserRepository';
import { config } from '../config/env';
import { UnauthorizedError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { EmailService } from './EmailService';
import { pool } from '../config/database';
import { inTransaction } from '../access/transaction';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { leaderRolePendingFor, roleNoteFor, setPasswordAndGrantPendingRole } from './TemporaryPassword';
import type { ServantActor } from './ServantLeadership';

/** password_reset_tokens.token holds this hash; the link in the email carries the token itself */
const hashResetToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');

const logger = new Logger('AuthService');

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

    const result = await pool.query(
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

    logger.warn('All refresh tokens revoked for user', { userId, reason });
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
      throw new UnauthorizedError('Email sau parolă incorectă');
    }

    if (!user) {
      throw new UnauthorizedError('Email/telefon sau parolă incorectă');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedError('Email sau parolă incorectă');
    }

    // Only after the password, so the state of an account is not shown to strangers.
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
    await this.storeRefreshToken(user.id, refreshToken, metadata);
    await this.userRepository.touchLastLogin(user.id);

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

  async register(
    email: string,
    password: string,
    memberId?: number,
    gdprConsent?: {
      consentGiven: boolean;
      ipAddress: string;
      privacyPolicyVersion: string;
      termsVersion: string;
    }
  ) {
    const existingUser = await this.userRepository.findByEmail(email);

    if (existingUser) {
      throw new ValidationError('Email-ul este deja folosit');
    }

    if (memberId && await this.userRepository.findByMemberId(memberId)) {
      throw new ValidationError('Această persoană are deja un cont.');
    }

    if (password.length < 8) {
      throw new ValidationError('Parola trebuie să aibă minim 8 caractere');
    }

    // GDPR consent is required for registration
    if (!gdprConsent || !gdprConsent.consentGiven) {
      throw new ValidationError('Trebuie să acceptați Politica de Confidențialitate și Termenii și Condițiile');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await this.userRepository.create(
      email,
      hashedPassword,
      memberId
    );

    // Record GDPR consent
    if (gdprConsent && gdprConsent.consentGiven) {
      await pool.query(
        `UPDATE users SET
          gdpr_consent_given = true,
          gdpr_consent_date = CURRENT_TIMESTAMP,
          gdpr_consent_ip = $1,
          privacy_policy_version = $2,
          terms_version = $3
         WHERE id = $4`,
        [
          gdprConsent.ipAddress,
          gdprConsent.privacyPolicyVersion,
          gdprConsent.termsVersion,
          user.id,
        ]
      );
    }

    logger.info('New user registered with GDPR consent', { userId: user.id });

    return {
      id: user.id,
      email: user.email,
      memberId: user.member_id,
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
    newPassword: string
  ): Promise<void> {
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
    await setPasswordAndGrantPendingRole(userId, hashedPassword);

    logger.info('Password changed successfully', { userId });

    void pool.query(
      'SELECT full_name FROM members WHERE id = $1',
      [user.member_id]
    ).then(memberResult => this.emailService.sendPasswordChangedEmail(
      user.email,
      memberResult.rows[0]?.full_name || 'Utilizator'
    )).catch(() => {
      logger.error('Password change notification could not be sent');
    });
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

    // Only the hash is stored, so reading the database or a backup does not give a usable link
    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, hashResetToken(resetToken), expiresAt]
    );

    // Get member name for personalized email
    const memberResult = await pool.query(
      `SELECT COALESCE(m.full_name, u.display_name) AS full_name
       FROM users u LEFT JOIN members m ON m.id = u.member_id WHERE u.id = $1`,
      [user.id]
    );
    const memberName = memberResult.rows[0]?.full_name || 'Utilizator';

    // Send reset email
    try {
      await this.emailService.sendPasswordResetEmail(email, resetToken, memberName, { invitation, validForHours });
      logger.info('Password reset email sent', { email });
    } catch (err) {
      logger.error('Failed to send password reset email', err as Error);
      throw new Error('Eroare la trimiterea email-ului de resetare');
    }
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

    // One conditional update spends the token, so two requests with the same link cannot both succeed
    const spent = await pool.query(
      `UPDATE password_reset_tokens
       SET used = true, used_at = CURRENT_TIMESTAMP
       WHERE token = $1 AND used = false
       RETURNING user_id, expires_at`,
      [hashResetToken(token)]
    );

    if (spent.rows.length === 0) {
      throw new ValidationError('Token invalid sau expirat. Te rugăm să soliciți un nou link de resetare.');
    }

    const tokenData = spent.rows[0];
    if (new Date() > new Date(tokenData.expires_at)) {
      throw new ValidationError('Token-ul a expirat. Te rugăm să soliciți un nou link de resetare.');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await setPasswordAndGrantPendingRole(tokenData.user_id, hashedPassword);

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
    });

    logger.info('Account created for member', { memberId, email });
    void pool.query('SELECT full_name FROM members WHERE id = $1', [memberId])
      .then(member => this.emailService.sendAccountWelcomeEmail(
        email,
        member.rows[0]?.full_name || 'Utilizator'
      )).catch(() => {
      logger.error('Account welcome notification could not be sent');
    });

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
