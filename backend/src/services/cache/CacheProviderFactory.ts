import { ICacheProvider } from './ICacheProvider';
import { InMemoryCacheProvider } from './InMemoryCacheProvider';
import { RedisCacheProvider } from './RedisCacheProvider';
import { Logger } from '../../utils/logger';

const logger = new Logger('CacheProviderFactory');

export type CacheProviderType = 'memory' | 'redis';

/**
 * Factory for creating cache providers
 * Centralizes provider creation logic
 */
export class CacheProviderFactory {
  private static instance: ICacheProvider | null = null;

  /**
   * Get or create cache provider singleton
   * Uses environment variable CACHE_PROVIDER to determine type
   * Falls back to in-memory if Redis is not available
   */
  static getProvider(): ICacheProvider {
    if (this.instance) {
      return this.instance;
    }

    const providerType = (process.env.CACHE_PROVIDER || 'memory') as CacheProviderType;

    this.instance = this.createProvider(providerType);
    return this.instance;
  }

  /**
   * Create specific provider type
   */
  private static createProvider(type: CacheProviderType): ICacheProvider {
    switch (type) {
      case 'redis':
        try {
          logger.info('Initializing Redis cache provider');
          return new RedisCacheProvider(process.env.REDIS_URL);
        } catch (error) {
          logger.warn('Redis not available, falling back to in-memory cache');
          return new InMemoryCacheProvider();
        }

      case 'memory':
      default:
        logger.info('Initializing in-memory cache provider');
        return new InMemoryCacheProvider();
    }
  }

  /**
   * Reset singleton (useful for testing)
   */
  static reset(): void {
    this.instance = null;
  }
}
