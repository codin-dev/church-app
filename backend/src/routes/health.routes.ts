import { Router, Request, Response } from 'express';
import { pool } from '../config/database';
import { INSTANCE_ID } from '../setup/instance';
import { publicUrlConfig } from '../config/publicUrl';
import { appVersion } from '../config/version';

const router = Router();

/**
 * Basic health check endpoint
 * Returns 200 if server is running
 */
router.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    version: appVersion(),
    instanceId: INSTANCE_ID,
    // The address this process uses (the saved domain is read at start), so `manage.sh domain show` can tell a restart is due
    address: publicUrlConfig().frontendUrl,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

/**
 * Detailed health check with database connection
 * Returns 200 if server + database are healthy
 */
router.get('/health/detailed', async (_req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    // Check database connection
    await pool.query('SELECT 1');
    const dbResponseTime = Date.now() - startTime;

    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        database: {
          status: 'ok',
          responseTime: `${dbResponseTime}ms`,
        },
      },
      environment: process.env.NODE_ENV || 'development',
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        database: {
          status: 'error',
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      },
      environment: process.env.NODE_ENV || 'development',
    });
  }
});

/**
 * Readiness check - for Kubernetes/load balancers
 * Returns 200 when app is ready to receive traffic
 */
router.get('/ready', async (_req: Request, res: Response) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ ready: true });
  } catch (error) {
    res.status(503).json({ ready: false });
  }
});

/**
 * Liveness check - for Kubernetes/load balancers
 * Returns 200 if app is alive (even if not ready)
 */
router.get('/live', (_req: Request, res: Response) => {
  res.status(200).json({ alive: true });
});

export default router;
