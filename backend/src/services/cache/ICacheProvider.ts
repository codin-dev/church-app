/**
 * Cache provider interface
 * Defines contract for any cache implementation (in-memory, Redis, Memcached, etc.)
 */
export interface ICacheProvider {
  /**
   * Get value from cache
   * @param key Cache key
   * @returns Cached value as string or null if not found/expired
   */
  get(key: string): Promise<string | null>;

  /**
   * Set value in cache with TTL
   * @param key Cache key
   * @param value Value to cache (will be serialized)
   * @param ttlMs Time to live in milliseconds
   */
  set(key: string, value: string, ttlMs: number): Promise<void>;

  /**
   * Delete specific key from cache
   * @param key Cache key to delete
   */
  delete(key: string): Promise<void>;

  /**
   * Delete all keys matching pattern
   * @param pattern Key pattern (e.g., "user:*")
   */
  deletePattern(pattern: string): Promise<void>;

  /**
   * Clear all cache
   */
  clear(): Promise<void>;

  /**
   * Check if cache provider is connected/ready
   */
  isReady(): Promise<boolean>;

  /**
   * Get cache statistics
   */
  getStats(): Promise<{ keys: number; provider: string }>;
}
