/**
 * Cache module exports
 * Provides clean API for caching functionality
 */

export { CacheService } from './CacheService';
export { CacheProviderFactory } from './CacheProviderFactory';
export { ICacheProvider } from './ICacheProvider';
export { InMemoryCacheProvider } from './InMemoryCacheProvider';
export { RedisCacheProvider } from './RedisCacheProvider';
export type { CacheProviderType } from './CacheProviderFactory';
