import { ICacheProvider } from './ICacheProvider';
import { Logger } from '../../utils/logger';

const logger = new Logger('RedisCacheProvider');

/**
 * Redis cache provider implementation
 * Distributed cache, shared across processes/servers
 * Good for production multi-server deployments
 *
 * Note: Requires redis package to be installed
 * npm install redis
 * npm install @types/redis --save-dev
 */
export class RedisCacheProvider implements ICacheProvider {
  private client: any; // Redis client type
  private isConnected: boolean = false;

  constructor(redisUrl?: string) {
    // Lazy import to avoid requiring redis when not used
    try {
      const redis = require('redis');
      this.client = redis.createClient({
        url: redisUrl || process.env.REDIS_URL || 'redis://localhost:6379',
      });

      this.client.on('error', (err: Error) => {
        logger.error('Redis error:', err);
        this.isConnected = false;
      });

      this.client.on('connect', () => {
        logger.info('Redis connected');
        this.isConnected = true;
      });

      this.client.connect().catch((err: Error) => {
        logger.error('Failed to connect to Redis:', err);
      });
    } catch (error) {
      logger.warn('Redis not available, falling back to in-memory cache');
      throw new Error('Redis not available');
    }
  }

  async get(key: string): Promise<string | null> {
    if (!this.isConnected) {
      return null;
    }

    try {
      return await this.client.get(key);
    } catch (error) {
      logger.error('Redis GET error:', error as Error);
      return null;
    }
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      // Redis uses seconds for PX option, but we'll use milliseconds
      await this.client.set(key, value, {
        PX: ttlMs, // milliseconds
      });
    } catch (error) {
      logger.error('Redis SET error:', error as Error);
    }
  }

  async delete(key: string): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      await this.client.del(key);
    } catch (error) {
      logger.error('Redis DELETE error:', error as Error);
    }
  }

  async deletePattern(pattern: string): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      const keys = await this.client.keys(pattern);
      if (keys.length > 0) {
        await this.client.del(keys);
      }
    } catch (error) {
      logger.error('Redis DELETE PATTERN error:', error as Error);
    }
  }

  async clear(): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      await this.client.flushDb();
    } catch (error) {
      logger.error('Redis CLEAR error:', error as Error);
    }
  }

  async isReady(): Promise<boolean> {
    return this.isConnected;
  }

  async getStats(): Promise<{ keys: number; provider: string }> {
    if (!this.isConnected) {
      return { keys: 0, provider: 'redis (disconnected)' };
    }

    try {
      const info = await this.client.dbSize();
      return {
        keys: info,
        provider: 'redis',
      };
    } catch (error) {
      logger.error('Redis STATS error:', error as Error);
      return { keys: 0, provider: 'redis (error)' };
    }
  }

  /**
   * Close Redis connection
   */
  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.isConnected = false;
    }
  }
}
