import { inTransaction } from '../access/transaction';
import { notifyLogin } from '../services/notifications/login';
import { Response } from 'express';
import { WebAuthnService } from '../services/WebAuthnService';
import { AuthService } from '../services/AuthService';
import { UserRepository } from '../repositories/UserRepository';
import { AuthenticatedRequest } from '../types';
import { asyncHandler } from '../middleware/errorHandler';
import { ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';

const logger = new Logger('WebAuthnController');

export class WebAuthnController {
  private webAuthnService: WebAuthnService;
  private authService: AuthService;
  private userRepository: UserRepository;

  constructor() {
    this.webAuthnService = new WebAuthnService();
    this.authService = new AuthService();
    this.userRepository = new UserRepository();
  }

  /**
   * GET /auth/webauthn/config
   * Public endpoint - returns WebAuthn configuration
   */
  getConfig = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const config = await this.webAuthnService.getConfig();

    // Cache headers to reduce unnecessary requests (5 minutes client-side cache)
    res.setHeader('Cache-Control', 'public, max-age=300'); // 5 minutes
    res.setHeader('Vary', 'Accept-Encoding');

    res.json({
      success: true,
      data: config,
    });
  });

  /**
   * POST /auth/webauthn/register/options
   * Protected - generate registration options for current user
   */
  getRegisterOptions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      throw new ValidationError('Utilizator neautentificat');
    }

    const user = await this.userRepository.findById(req.user.id);
    if (!user) {
      throw new ValidationError('Utilizator negăsit');
    }

    const options = await this.webAuthnService.generateRegistrationOptions(
      user.id,
      user.email,
      user.email // Could be full name if available from members table
    );

    res.json({
      success: true,
      data: options,
    });
  });

  /**
   * POST /auth/webauthn/register/verify
   * Protected - verify and store credential
   */
  verifyRegistration = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      throw new ValidationError('Utilizator neautentificat');
    }

    const { credential, deviceName } = req.body;

    if (!credential) {
      throw new ValidationError('Credential lipsă');
    }

    const result = await this.webAuthnService.verifyRegistration(req.user.id, credential, deviceName);

    logger.info('Passkey enrolled', {
      userId: req.user.id,
      credentialId: result.credentialId,
      deviceName,
    });

    res.json({
      success: true,
      data: result,
      message: 'Passkey înregistrat cu succes',
    });
  });

  /**
   * POST /auth/webauthn/login/options
   * Public - generate authentication options
   */
  getLoginOptions = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { email, allowConditionalUI } = req.body;

    const options = await this.webAuthnService.generateAuthenticationOptions(email, allowConditionalUI || false);

    res.json({
      success: true,
      data: options,
    });
  });

  /**
   * POST /auth/webauthn/login/verify
   * Public - verify authentication and return JWT tokens
   */
  verifyLogin = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { credential } = req.body;

    if (!credential) {
      throw new ValidationError('Credential lipsă');
    }

    // Verify WebAuthn response
    const authResult = await this.webAuthnService.verifyAuthentication(credential);

    if (!authResult.verified) {
      throw new ValidationError('Autentificare eșuată');
    }

    // Get user data
    const user = await this.userRepository.findById(authResult.userId);
    if (!user || !user.is_active) {
      throw new ValidationError('Utilizator invalid sau inactiv');
    }

    // Get roles and permissions
    const { roles, permissions } = await this.userRepository.getUserRolesAndPermissions(user.id);

    // Generate JWT tokens (reuse existing auth service logic)
    const accessToken = (this.authService as any).generateAccessToken(user.id, user.email, roles, permissions);
    const refreshToken = (this.authService as any).generateRefreshToken(user.id);

    // Store refresh token
    const metadata = {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    };
    await inTransaction(async () => {
      await (this.authService as any).storeRefreshToken(user.id, refreshToken, metadata);
      await this.userRepository.touchLastLogin(user.id);
      await notifyLogin(user.id);
    });

    logger.info('WebAuthn login successful', {
      userId: user.id,
      credentialId: authResult.credentialId,
    });

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          email: user.email,
          roles,
          permissions,
        },
      },
      message: 'Autentificare cu succes',
    });
  });

  /**
   * GET /auth/webauthn/credentials
   * Protected - list user's credentials
   */
  listCredentials = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      throw new ValidationError('Utilizator neautentificat');
    }

    const credentials = await this.webAuthnService.listCredentials(req.user.id);

    // Don't send sensitive data to client
    const sanitizedCredentials = credentials.map((cred) => ({
      id: cred.id,
      credentialId: cred.credentialId,
      deviceName: cred.deviceName,
      transports: cred.transports,
      lastUsedAt: cred.lastUsedAt,
      backupEligible: cred.backupEligible,
      backupState: cred.backupState,
      createdAt: cred.createdAt,
    }));

    res.json({
      success: true,
      data: sanitizedCredentials,
    });
  });

  /**
   * DELETE /auth/webauthn/credentials/:id
   * Protected - delete a credential
   */
  deleteCredential = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      throw new ValidationError('Utilizator neautentificat');
    }

    const credentialId = parseInt(req.params.id);
    if (isNaN(credentialId)) {
      throw new ValidationError('ID credential invalid');
    }

    await this.webAuthnService.deleteCredential(req.user.id, credentialId);

    res.json({
      success: true,
      message: 'Credential șters cu succes',
    });
  });

  /**
   * PATCH /auth/webauthn/credentials/:id
   * Protected - rename a credential
   */
  renameCredential = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      throw new ValidationError('Utilizator neautentificat');
    }

    const credentialId = parseInt(req.params.id);
    if (isNaN(credentialId)) {
      throw new ValidationError('ID credential invalid');
    }

    const { deviceName } = req.body;
    if (!deviceName || typeof deviceName !== 'string') {
      throw new ValidationError('Nume dispozitiv invalid');
    }

    await this.webAuthnService.renameCredential(req.user.id, credentialId, deviceName);

    res.json({
      success: true,
      message: 'Credential redenumit cu succes',
    });
  });
}
