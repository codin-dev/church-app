import { Request, Response } from 'express';
import { AuthService } from '../services/AuthService';
import { Logger } from '../utils/logger';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

const logger = new Logger('AuthController');

export class AuthController {
  private authService: AuthService;

  constructor() {
    this.authService = new AuthService();
  }

  login = asyncHandler(async (req: Request, res: Response) => {
    // Accept both 'email' and 'emailOrPhone' for backwards compatibility
    const { email, emailOrPhone, password } = req.body;
    const identifier = emailOrPhone || email;

    // Get client metadata for token tracking
    const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
                      req.socket.remoteAddress ||
                      'unknown';
    const userAgent = req.headers['user-agent'];

    const result = await this.authService.login(identifier, password, {
      ipAddress,
      userAgent,
    });

    res.json({
      success: true,
      data: result,
    });
  });

  refreshToken = asyncHandler(async (req: Request, res: Response) => {
    const { refreshToken } = req.body;

    // Get client metadata for token tracking
    const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
                      req.socket.remoteAddress ||
                      'unknown';
    const userAgent = req.headers['user-agent'];

    const result = await this.authService.refreshAccessToken(refreshToken, {
      ipAddress,
      userAgent,
    });

    res.json({
      success: true,
      data: result,
    });
  });

  changePassword = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { oldPassword, newPassword } = req.body;
      const userId = req.user!.id;

      // The other sessions end; this device continues with the new tokens
      const tokens = await this.authService.changePassword(userId, oldPassword, newPassword, {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json({
        success: true,
        message: 'Parola a fost schimbată cu succes',
        data: tokens,
      });
    }
  );

  logout = asyncHandler(async (req: Request, res: Response) => {
    await this.authService.logout(req.body.refreshToken);
    res.json({ success: true });
  });

  me = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({
      success: true,
      data: req.user,
    });
  });

  requestPasswordReset = asyncHandler(
    async (req: Request, res: Response) => {
      const { email } = req.body;

      // In the background: waiting for the mail server, or failing when it cannot send, would tell a real
      // account from an unknown address. A failure is in the log.
      void this.authService.requestPasswordReset(email).catch(error => {
        logger.error('Password reset request failed', error as Error);
      });

      res.json({
        success: true,
        message: 'Dacă email-ul există în sistem, veți primi un link de resetare.',
      });
    }
  );

  resetPassword = asyncHandler(async (req: Request, res: Response) => {
    const { token, newPassword } = req.body;

    await this.authService.resetPassword(token, newPassword);

    res.json({
      success: true,
      message: 'Parola a fost resetată cu succes. Vă puteți autentifica cu noua parolă.',
    });
  });

  withdrawConsent = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;

      await this.authService.withdrawConsent(userId);

      res.json({
        success: true,
        message: 'Consimțământul a fost retras. Contul dumneavoastră a fost dezactivat.',
      });
    }
  );

  getConsentStatus = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;

      const consentStatus = await this.authService.getConsentStatus(userId);

      res.json({
        success: true,
        data: consentStatus,
      });
    }
  );
}
