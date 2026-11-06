import dotenv from 'dotenv';
import { publicUrlConfig } from './publicUrl';

dotenv.config();

// Public development fallbacks: production start refuses them (see the checks below)
const DEFAULT_JWT_SECRET = 'change-this-secret';
const DEFAULT_JWT_REFRESH_SECRET = 'change-refresh-secret';

export const config = {
  /** A getter: the wizard can change the address while the server runs */
  get publicUrl() {
    return publicUrlConfig();
  },
  proxy: {
    // Admin API of the bundled Caddy. From the environment only, never from a request
    caddyAdminUrl: (process.env.CADDY_ADMIN_URL || '').trim().replace(/\/+$/, ''),
    serverPublicIp: (process.env.SERVER_PUBLIC_IP || '').trim(),
  },
  server: {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT || '3000'),
    apiPrefix: process.env.API_PREFIX || '/api/v1',
  },
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    name: process.env.DB_NAME || 'church_db',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
  },
  jwt: {
    secret: (process.env.JWT_SECRET || DEFAULT_JWT_SECRET) as string,
    refreshSecret: (process.env.JWT_REFRESH_SECRET || DEFAULT_JWT_REFRESH_SECRET) as string,
    accessExpiry: (process.env.JWT_ACCESS_EXPIRY || '15m') as string,
    refreshExpiry: (process.env.JWT_REFRESH_EXPIRY || '7d') as string,
  },
  email: {
    smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: parseInt(process.env.SMTP_PORT || '587'),
    smtpUser: process.env.SMTP_USER || '',
    smtpPassword: process.env.SMTP_PASSWORD || '',
    get from() {
      return publicUrlConfig().emailFrom;
    },
  },
  upload: {
    directory: process.env.UPLOAD_DIR || './uploads',
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '5242880'),
  },
  rateLimit: {
    auth: {
      windowMs: parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
      maxRequests: parseInt(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS || '10'),
    },
    api: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000'), // 1 minute
      maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
    },
  },
  publicCertificate: {
    verificationSecret: process.env.PUBLIC_CERTIFICATE_VERIFICATION_SECRET ||
      (process.env.NODE_ENV === 'production' ? '' : 'local-development-only-public-certificate-secret'),
    verificationSmsMaxPerHour: Number(process.env.PUBLIC_CERTIFICATE_OTP_RATE_LIMIT_PER_HOUR || 200),
  },
  notification: {
    provider: (process.env.NOTIFICATION_PROVIDER || 'console') as 'console' | 'twilio' | 'email' | 'whatsapp',
  },
  // Web push: generate once with `npx web-push generate-vapid-keys`. Without keys push stays off.
  webPush: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    get subject() {
      return publicUrlConfig().vapidSubject;
    },
  },
};

if (config.server.nodeEnv === 'production') {
  // Only blank or the public default is refused; any other value keeps working
  if (!config.jwt.secret.trim() || config.jwt.secret === DEFAULT_JWT_SECRET) {
    throw new Error('JWT_SECRET must be configured in production');
  }
  if (!config.jwt.refreshSecret.trim() || config.jwt.refreshSecret === DEFAULT_JWT_REFRESH_SECRET) {
    throw new Error('JWT_REFRESH_SECRET must be configured in production');
  }
}
if (config.server.nodeEnv === 'production' && !config.publicCertificate.verificationSecret) {
  throw new Error('PUBLIC_CERTIFICATE_VERIFICATION_SECRET must be configured in production');
}
if (config.server.nodeEnv === 'production' &&
    Buffer.byteLength(config.publicCertificate.verificationSecret, 'utf8') < 32) {
  throw new Error('PUBLIC_CERTIFICATE_VERIFICATION_SECRET must contain at least 32 bytes');
}
if (!Number.isSafeInteger(config.publicCertificate.verificationSmsMaxPerHour) ||
    config.publicCertificate.verificationSmsMaxPerHour < 1) {
  throw new Error('PUBLIC_CERTIFICATE_OTP_RATE_LIMIT_PER_HOUR must be a positive integer');
}
