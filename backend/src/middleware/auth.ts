import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';
import { AuthenticatedRequest } from '../types';
import { UnauthorizedError, ForbiddenError } from '../utils/errors';
import { asyncHandler } from './errorHandler';
import { loadLiveAccess } from '../access/accessCache';
import { hasPermission, isAdmin, isAdminOrSecretary } from '../access/checks';

interface JwtPayload {
  userId: number;
  email: string;
  roles: string[];
  permissions: string[];
  iat?: number;
}

export const authenticate = asyncHandler(
  async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      throw new UnauthorizedError('Token lipsă');
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, config.jwt.secret) as JwtPayload;
    } catch (error) {
      throw new UnauthorizedError('Token invalid sau expirat');
    }

    // Roles and permissions come from the database, so changes apply without logging in again.
    const live = await loadLiveAccess(decoded);
    if (!live) {
      throw new UnauthorizedError('Token invalid sau expirat');
    }
    if (!live.isActive) {
      throw new UnauthorizedError('Contul este dezactivat');
    }
    if (live.sessionsRevokedAt && (decoded.iat ?? 0) * 1000 < live.sessionsRevokedAt.getTime()) {
      throw new UnauthorizedError('Sesiunea a fost încheiată. Autentifică-te din nou.');
    }

    req.user = {
      id: decoded.userId,
      email: decoded.email,
      roles: live.roles,
      permissions: live.permissions,
    };

    next();
  }
);

export const authorize = (...requiredPermissions: string[]) => {
  return asyncHandler(
    async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
      if (!req.user) {
        throw new UnauthorizedError();
      }

      const allowed = requiredPermissions.some(permission => hasPermission(req.user!, permission));

      if (!allowed) {
        throw new ForbiddenError(
          'Nu aveți permisiunea necesară pentru această acțiune'
        );
      }

      next();
    }
  );
};

/** Only the admin role, whatever permissions other roles hold. */
export const requireAdmin = asyncHandler(
  async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    if (!isAdmin(req.user)) {
      throw new ForbiddenError('Doar administratorii au acces aici');
    }
    next();
  }
);

export const requireAdminOrSecretary = asyncHandler(
  async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new UnauthorizedError();
    }
    if (!isAdminOrSecretary(req.user)) {
      throw new ForbiddenError('Doar administratorii și secretarii au acces aici');
    }
    next();
  }
);
