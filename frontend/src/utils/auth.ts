import { jwtDecode } from 'jwt-decode';
import { refreshOnce } from '@/lib/authSession';

/**
 * Get a valid access token, refreshing it if necessary
 * Checks if the current token is expired or about to expire (within buffer time)
 * and automatically refreshes it before returning
 *
 * @param bufferSeconds - Number of seconds before expiry to consider token as needing refresh (default: 10)
 * @returns Valid access token or null if authentication failed
 */
export async function getValidAccessToken(bufferSeconds: number = 10): Promise<string | null> {
  const token = localStorage.getItem('accessToken');
  if (!token) return null;

  try {
    // If token is still valid (more than buffer time), return it
    const decoded = jwtDecode<{ exp: number }>(token);
    if (decoded.exp - Date.now() / 1000 > bufferSeconds) return token;
  } catch (error) {
    // A corrupted token: try to recover with the refresh token below.
    console.error('Error decoding token, attempting refresh:', error);
  }

  // Expired, about to expire or unreadable: renew through the app-wide refresh.
  const result = await refreshOnce();
  return result.status === 'refreshed' ? result.accessToken : null;
}

/**
 * Clear all authentication tokens from localStorage
 */
export function clearAuthTokens(): void {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
}

/**
 * Check if user is authenticated (has a valid token)
 * Does not refresh the token, only checks if one exists
 */
export function isAuthenticated(): boolean {
  return !!localStorage.getItem('accessToken');
}

/**
 * Get the current access token without validation or refresh
 * Use getValidAccessToken() instead if you need to ensure the token is valid
 */
export function getAccessToken(): string | null {
  return localStorage.getItem('accessToken');
}
