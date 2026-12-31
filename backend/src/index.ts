import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { hasValidAccessToken } from './middleware/apiRateLimitSkip';
import path from 'path';
import { config } from './config/env';
import { assertPublicUrlConfigured } from './config/publicUrl';
import { checkStartupKeys } from './config/startupChecks';
import { restorePrefix } from './middleware/restorePrefix';
import { mapChanges } from './services/MapChanges';
import { pool, waitForDatabase } from './config/database';
import { mountModuleGates } from './middleware/requireModule';
import { requireSetupComplete } from './middleware/requireSetupComplete';
import { SetupService } from './setup/SetupService';
import { errorHandler } from './middleware/errorHandler';
import { Logger } from './utils/logger';
import { startUpdateFeed } from './services/releaseNotice/UpdateFeedService';
import { warnIfChangelogMissing } from './services/releaseNotice/bundledChangelog';
import { appVersion } from './config/version';
import healthRoutes from './routes/health.routes';
import systemRoutes from './routes/system.routes';
import authRoutes from './routes/auth.routes';
import memberRoutes from './routes/member.routes';
import memberTagRoutes from './routes/memberTag.routes';
import memberUpdateRequestRoutes from './routes/memberUpdateRequest.routes';
import familyRoutes from './routes/family.routes';
import registrationRoutes from './routes/registration.routes';
import baptismRequestRoutes from './routes/baptismRequest.routes';
import memberProjectRoutes from './routes/memberProject.routes';
import publicProjectRoutes from './routes/publicProject.routes';
import publicChurchRoutes from './routes/publicChurch.routes';
import certificateRoutes from './routes/certificate.routes';
import reportRoutes from './routes/report.routes';
import importRoutes from './routes/import.routes';
import settingsRoutes from './routes/settings.routes';
import dashboardRoutes from './routes/dashboard.routes';
import memberProfileRoutes from './routes/memberProfile.routes';
import accountClaimRoutes from './routes/accountClaim.routes';
import accountClaimReviewRoutes from './routes/accountClaimReview.routes';
import accessRoutes from './routes/access.routes';
import secretariatReportRoutes from './routes/secretariatReport.routes';
import documentRoutes from './routes/document.routes';
import legalRoutes from './routes/legal.routes';
import eventRoutes from './routes/event.routes';
import churchTimelineRoutes from './routes/churchTimeline.routes';
import committeeRoutes from './routes/committee.routes';
import meetingMinutesRoutes from './routes/meetingMinutes.routes';
import inventoryRoutes from './routes/inventory.routes';
import smsSettingsRoutes from './routes/smsSettings.routes';
import diagnosticsRoutes from './routes/diagnostics.routes';
import churchServantsRoutes from './routes/churchServants.routes';
import servantTypeRoutes from './routes/servantType.routes';
import committeeRoleRoutes from './routes/committeeRole.routes';
import ministryRoleRoutes from './routes/ministryRole.routes';
import scheduleRoutes from './routes/schedule.routes';
import { startGeocoding } from './services/GeocodingService';
import communityMapRoutes from './routes/communityMap.routes';
import agendaRoutes from './routes/agenda.routes';
import { startNotificationWorker } from './services/notifications/worker';
import { startAgendaReminders } from './services/agendaReminders';
import singingGroupRoutes from './routes/singingGroup.routes';
import projectRoutes from './routes/project.routes';
import communicationRoutes from './routes/communication.routes';
import pushRoutes from './routes/push.routes';
import registryRoutes from './routes/registry.routes';
import letterTypeRoutes from './routes/letterType.routes';
import letterRoutes from './routes/letter.routes';
import songsHubRoutes from './routes/songsHub.routes';
import { createSetupRouter } from './setup/setup.routes';
import { recordRunningVersionOnStart } from './repositories/ReleaseNoticeRepository';
import { loadVapidKeys } from './services/vapidKeys';
import { loadSavedDomain } from './setup/DomainService';
import { recoverPendingProxy } from './setup/proxyRecovery';
import { createRecoveryKitRouter } from './routes/recoveryKit.routes';
import { warnIfUploadsOverEmptyDatabase } from './setup/uploadsOverEmptyDatabase';
import { sealStoredSecrets } from './setup/sealStoredSecrets';
import { appCors, mountOidc } from './oidc/mountOidc';
import { purgeExpiredOidcPayloads } from './oidc/PgAdapter';

const logger = new Logger('Server');
const app = express();

// Trust proxy - required when behind Nginx reverse proxy
app.set('trust proxy', 1);

// Strict rate limiter for auth endpoints (prevents brute force)
// Configured via AUTH_RATE_LIMIT_* environment variables
const authLimiter = rateLimit({
  windowMs: config.rateLimit.auth.windowMs,
  max: config.rateLimit.auth.maxRequests,
  handler: (_req, res) => {
    const minutes = Math.ceil(config.rateLimit.auth.windowMs / 60000);
    res.status(429).json({
      success: false,
      message: `Prea multe încercări. Încercați din nou în ${minutes} minute.`,
    });
  },
  skip: (req) => {
    // Skip rate limiting for /auth/me (used for checking auth status)
    if (req.path === '/me') return true;

    // Skip strict rate limiting for ALL WebAuthn endpoints
    // WebAuthn has built-in security (cryptographic signatures, challenge-response)
    // These endpoints are still protected by the lenient apiLimiter (100 req/min)
    if (req.path.startsWith('/webauthn/')) return true;

    return false;
  },
});

// Lenient rate limiter for general API (prevents DDoS)
// Configured via RATE_LIMIT_* environment variables
const apiLimiter = rateLimit({
  windowMs: config.rateLimit.api.windowMs,
  max: config.rateLimit.api.maxRequests,
  handler: (_req, res) => {
    const seconds = Math.ceil(config.rateLimit.api.windowMs / 1000);
    res.status(429).json({
      success: false,
      message: `Prea multe cereri. Încercați din nou în ${seconds} secunde.`,
    });
  },
  // Signed-in users (a valid token, not just any Authorization header) are limited per user where needed
  skip: hasValidAccessToken,
});

app.use(helmet());

// Coolify without "Keep prefixes" strips the API prefix; put it back before CORS, the OIDC provider and the setup gate
// see it (it leaves the health routes alone)
app.use(restorePrefix(config.server.apiPrefix));
app.use(appCors);

// The OIDC provider reads raw request bodies itself, so it comes before the body parsers (404 until a hub is connected)
mountOidc(app);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(apiLimiter); // Apply lenient rate limiting globally

// SECURITY NOTE: Public static file serving is DISABLED for confidential files.
// Documents and certificates are served through authenticated API endpoints:
// - Documents: /api/v1/documents/:id/download
// - Certificates: /api/v1/certificates/issued/:id/download
//
// Uncomment the line below ONLY if you need to serve non-confidential static files
// app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Health check endpoints (no rate limiting, no auth required)
app.use('/', healthRoutes);

// Until the first-run setup is complete only the setup routes and sign-in answer; all else is 503
const setupService = new SetupService();
app.use(config.server.apiPrefix, requireSetupComplete(setupService));

// Apply strict rate limiting to sensitive endpoints
app.use(`${config.server.apiPrefix}/auth`, authLimiter, authRoutes);
// authLimiter, not only apiLimiter: that one skips requests with an Authorization header
app.use(`${config.server.apiPrefix}/setup`, createSetupRouter(setupService, authLimiter));
app.use(`${config.server.apiPrefix}/account-claim`, authLimiter, accountClaimRoutes);
app.use(`${config.server.apiPrefix}/recovery-kit`, createRecoveryKitRouter(authLimiter));

// Modules a church switched off answer 403 on every route, public ones included
mountModuleGates(app);

// Regular routes (protected by lenient apiLimiter or skipped if authenticated)
app.use(`${config.server.apiPrefix}/members`, memberRoutes);
// /member-tags and /members/:id/tags
app.use(config.server.apiPrefix, memberTagRoutes);
app.use(config.server.apiPrefix, memberUpdateRequestRoutes);
app.use(`${config.server.apiPrefix}/families`, familyRoutes);
app.use(`${config.server.apiPrefix}/registrations`, registrationRoutes);
app.use(`${config.server.apiPrefix}/account-claims`, accountClaimReviewRoutes);
app.use(`${config.server.apiPrefix}/baptism-requests`, baptismRequestRoutes);
app.use(`${config.server.apiPrefix}/certificates`, certificateRoutes);
app.use(`${config.server.apiPrefix}/reports`, reportRoutes);
app.use(`${config.server.apiPrefix}/import`, importRoutes);
app.use(`${config.server.apiPrefix}/settings`, settingsRoutes);
app.use(`${config.server.apiPrefix}/system`, systemRoutes);
app.use(`${config.server.apiPrefix}/communications`, communicationRoutes);
app.use(`${config.server.apiPrefix}/push`, pushRoutes);
app.use(`${config.server.apiPrefix}/sms-settings`, smsSettingsRoutes);
app.use(`${config.server.apiPrefix}/dashboard`, dashboardRoutes);
app.use(`${config.server.apiPrefix}/profile`, memberProfileRoutes);
app.use(`${config.server.apiPrefix}/access`, accessRoutes);
app.use(`${config.server.apiPrefix}/secretariat-reports`, secretariatReportRoutes);
app.use(`${config.server.apiPrefix}/legal`, legalRoutes);
app.use(`${config.server.apiPrefix}/events`, eventRoutes);
app.use(`${config.server.apiPrefix}/church-timeline`, churchTimelineRoutes);
app.use(`${config.server.apiPrefix}/committees`, committeeRoutes);
app.use(`${config.server.apiPrefix}/meeting-minutes`, meetingMinutesRoutes);
app.use(`${config.server.apiPrefix}/inventory`, inventoryRoutes);
app.use(`${config.server.apiPrefix}/diagnostics`, diagnosticsRoutes);
app.use(`${config.server.apiPrefix}/church-servants`, churchServantsRoutes);
app.use(`${config.server.apiPrefix}/servant-types`, servantTypeRoutes);
app.use(`${config.server.apiPrefix}/committee-roles`, committeeRoleRoutes);
app.use(`${config.server.apiPrefix}/ministry-roles`, ministryRoleRoutes);
app.use(`${config.server.apiPrefix}/schedules`, scheduleRoutes);
app.use(`${config.server.apiPrefix}/community-map`, communityMapRoutes);
app.use(`${config.server.apiPrefix}/agenda`, agendaRoutes);
app.use(`${config.server.apiPrefix}/singing-groups`, singingGroupRoutes);
app.use(`${config.server.apiPrefix}/projects`, projectRoutes);
app.use(`${config.server.apiPrefix}/registry`, registryRoutes);
app.use(`${config.server.apiPrefix}/letter-types`, letterTypeRoutes);
app.use(`${config.server.apiPrefix}/letters`, letterRoutes);
app.use(`${config.server.apiPrefix}/songs-hub`, songsHubRoutes);
app.use(`${config.server.apiPrefix}/member-projects`, memberProjectRoutes);
app.use(`${config.server.apiPrefix}/public/projects`, publicProjectRoutes);
app.use(`${config.server.apiPrefix}/public/church`, publicChurchRoutes);
app.use(`${config.server.apiPrefix}`, documentRoutes);

app.use(errorHandler);

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes expired OIDC sessions, codes and tokens a minute after startup, then once a day; never keeps the process
 * alive or stops it
 */
function startOidcPurge(): void {
  const purge = () => {
    purgeExpiredOidcPayloads()
      .then((count) => { if (count > 0) logger.info(`Purged ${count} expired OIDC records`); })
      .catch((error) => logger.error('Purging expired OIDC records failed', error as Error));
  };
  setTimeout(purge, 60_000).unref();
  setInterval(purge, DAY_MS).unref();
}

const startServer = async () => {
  try {
    if (config.server.nodeEnv === 'production') {
      const problems = checkStartupKeys(process.env);
      if (problems.length > 0) {
        problems.forEach(problem => logger.error(problem));
        process.exit(1);
      }
    }
    assertPublicUrlConfigured();
    const dbConnected = await waitForDatabase();
    if (!dbConnected) {
      throw new Error('Database connection failed after multiple retries');
    }

    logger.info('Database connected successfully');
    await loadSavedDomain();
    void recoverPendingProxy(); // logs its own failures; never stops the server

    // The setup code goes to this one console line only: not to the logger, the audit log or an error
    const setupCode = await setupService.ensureCode();
    if (setupCode) console.log(`Cod de configurare (valabil până la următoarea pornire): ${setupCode}`);
    await warnIfUploadsOverEmptyDatabase(setupService, path.resolve(config.upload.directory), logger);

    try {
      await sealStoredSecrets();
    } catch (error) {
      // Never stops the server; the keys stay readable in clear and the next start tries again
      logger.warn(`Saved SMS and AI keys could not be encrypted (${(error as Error).message})`);
    }

    try {
      const { source } = await loadVapidKeys();
      logger.info(`Web push keys ready (source: ${source})`);
    } catch (error) {
      // Never stops the server; push stays off (e.g. the email encryption key changed since the keys were stored)
      logger.warn(`Web push is off: the VAPID keys could not be loaded (${(error as Error).message})`);
    }

    await recordRunningVersionOnStart(); // logs its own failures; never stops the server
    warnIfChangelogMissing(appVersion(), (message) => logger.warn(message));

    app.listen(config.server.port, () => {
      logger.info(`Server running on port ${config.server.port}`);
      logger.info(`Environment: ${config.server.nodeEnv}`);
    });
    mapChanges.start(pool);
    startGeocoding();
    startNotificationWorker();
    startAgendaReminders();
    startOidcPurge();
    startUpdateFeed();
  } catch (error) {
    logger.error('Failed to start server', error as Error);
    process.exit(1);
  }
};

startServer();
