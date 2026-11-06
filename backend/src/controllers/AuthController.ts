import { Request, Response } from 'express';
import { AuthService } from '../services/AuthService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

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

  register = asyncHandler(async (req: Request, res: Response) => {
    const { email, password, memberId, gdprConsent } = req.body;

    // Get client IP address (supports proxy)
    const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
                      req.socket.remoteAddress ||
                      'unknown';

    const consentData = gdprConsent ? {
      ...gdprConsent,
      ipAddress,
    } : undefined;

    const result = await this.authService.register(email, password, memberId, consentData);

    res.status(201).json({
      success: true,
      message: 'Cont creat cu succes',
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

      await this.authService.changePassword(userId, oldPassword, newPassword);

      res.json({
        success: true,
        message: 'Parola a fost schimbată cu succes',
      });
    }
  );

  me = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({
      success: true,
      data: req.user,
    });
  });

  requestPasswordReset = asyncHandler(
    async (req: Request, res: Response) => {
      const { email } = req.body;

      await this.authService.requestPasswordReset(email);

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
