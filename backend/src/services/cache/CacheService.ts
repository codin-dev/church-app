import { Logger } from '../../utils/logger';
import { ICacheProvider } from './ICacheProvider';

const logger = new Logger('CacheService');

interface CacheConfig {
  ttl: number; // Time to live in milliseconds
  name: string; // Cache name for logging
  provider: ICacheProvider; // Cache provider (in-memory, Redis, etc.)
}

/**
 * Generic cache service with pluggable providers
 * Supports both in-memory and distributed caching (Redis, etc.)
 * Follows Single Responsibility Principle and Dependency Inversion Principle
 */
export class CacheService<T> {
  private config: CacheConfig;

  constructor(config: CacheConfig) {
    this.config = config;
  }

  /**
   * Get value from cache
   * @param key Cache key
   * @returns Cached value or undefined if not found/expired
   */
  async get(key: string): Promise<T | undefined> {
    try {
      const fullKey = this.getFullKey(key);
      const cached = await this.config.provider.get(fullKey);

      if (!cached) {
        logger.debug(`Cache miss: ${this.config.name}[${key}]`);
        return undefined;
      }

      logger.debug(`Cache hit: ${this.config.name}[${key}]`);
      return JSON.parse(cached) as T;
    } catch (error) {
      logger.error(`Cache get error: ${this.config.name}[${key}]`, error as Error);
      return undefined;
    }
  }

  /**
   * Set value in cache
   * @param key Cache key
   * @param value Value to cache
   */
  async set(key: string, value: T): Promise<void> {
    try {
      const fullKey = this.getFullKey(key);
      const serialized = JSON.stringify(value);
      await this.config.provider.set(fullKey, serialized, this.config.ttl);
      logger.debug(`Cache set: ${this.config.name}[${key}]`);
    } catch (error) {
      logger.error(`Cache set error: ${this.config.name}[${key}]`, error as Error);
    }
  }

  /**
   * Invalidate specific cache entry
   * @param key Cache key to invalidate
   */
  async invalidate(key: string): Promise<void> {
    try {
      const fullKey = this.getFullKey(key);
      await this.config.provider.delete(fullKey);
      logger.info(`Cache invalidated: ${this.config.name}[${key}]`);
    } catch (error) {
      logger.error(`Cache invalidate error: ${this.config.name}[${key}]`, error as Error);
    }
  }

  /**
   * Invalidate all cache entries for this service
   */
  async invalidateAll(): Promise<void> {
    try {
      const pattern = `${this.config.name}:*`;
      await this.config.provider.deletePattern(pattern);
      logger.info(`Cache cleared: ${this.config.name}`);
    } catch (error) {
      logger.error(`Cache clear error: ${this.config.name}`, error as Error);
    }
  }

  /**
   * Get or set pattern: fetch from cache or compute and cache
   * @param key Cache key
   * @param factory Function to compute value if not cached
   * @returns Cached or computed value
   */
  async getOrSet(key: string, factory: () => Promise<T>): Promise<T> {
    const cached = await this.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const value = await factory();
    await this.set(key, value);
    return value;
  }

  /**
   * Get cache statistics
   */
  async getStats(): Promise<{ name: string; ttl: number; provider: string }> {
    const providerStats = await this.config.provider.getStats();
    return {
      name: this.config.name,
      ttl: this.config.ttl,
      provider: providerStats.provider,
    };
  }

  /**
   * Build full cache key with namespace
   */
  private getFullKey(key: string): string {
    return `${this.config.name}:${key}`;
  }
}
