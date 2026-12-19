import { ApiResponse, LoginResponse } from '@/types';
import { loadingEvents } from './loadingEvents';
import { clearStoredTokens, refreshOnce, renewAfter401, type RefreshResult } from './authSession';
import { API_BASE } from './apiBase';

export { clearStoredTokens };

function bearerToken(headers: HeadersInit | undefined): string | null {
  const value = new Headers(headers).get('Authorization');
  return value?.startsWith('Bearer ') ? value.slice('Bearer '.length) : null;
}

class ApiClient {
  /**
   * Renews the session after a 401 for a request sent with `usedToken`, never navigating (for
   * public pages that read optionally as a member). Shares the app-wide refresh (`refreshOnce`);
   * a rejected refresh clears the tokens, an unavailable one keeps them.
   */
  tryRefresh(usedToken: string | null): Promise<RefreshResult> {
    return renewAfter401(usedToken);
  }

  /** The app-wide refresh: one request in flight, shared by every caller. */
  refreshOnce(): Promise<RefreshResult> {
    return refreshOnce();
  }

  private getHeaders(includeAuth: boolean = true): HeadersInit {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };

    if (includeAuth && typeof window !== 'undefined') {
      const token = localStorage.getItem('accessToken');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }

    return headers;
  }

  private async handleResponse<T>(response: Response, originalRequest?: { endpoint: string; options: RequestInit }): Promise<ApiResponse<T>> {
    // Handle 401 - try to refresh token
    if (response.status === 401 && originalRequest) {
      if (typeof window === 'undefined') {
        throw new Error('Unauthorized');
      }

      // Don't try to refresh on login page or if already refreshing login/refresh endpoints
      const isAuthEndpoint = originalRequest.endpoint === '/auth/login' ||
                             originalRequest.endpoint === '/auth/refresh';
      const isLoginPage = window.location.pathname === '/login';

      if (isAuthEndpoint || isLoginPage) {
        const data = await response.json();
        throw new Error(data.message || 'Unauthorized');
      }

      // One refresh for the whole app; skipped when the token was already renewed meanwhile.
      const result = await renewAfter401(bearerToken(originalRequest.options.headers));
      if (result.status === 'refreshed') {
        const retryResponse = await fetch(`${API_BASE}${originalRequest.endpoint}`, {
          ...originalRequest.options,
          headers: this.getHeaders(),
        });
        return this.handleResponse<T>(retryResponse);
      }
      if (result.status === 'rejected') {
        // The tokens are already cleared: the session is over.
        window.location.href = '/login';
        throw new Error('Session expired');
      }
      throw new Error('Sesiunea nu a putut fi reînnoită acum. Încearcă din nou.');
    }

    // 204 No Content (e.g. DELETE) has no body to parse
    if (response.status === 204) {
      return { success: true } as ApiResponse<T>;
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Eroare de server');
    }

    return data;
  }

  async post<T>(endpoint: string, body: unknown, includeAuth = true, backgroundSignal?: AbortSignal): Promise<ApiResponse<T>> {
    if (!backgroundSignal) loadingEvents.emitStart();
    try {
      const options: RequestInit = {
        method: 'POST',
        headers: this.getHeaders(includeAuth),
        body: JSON.stringify(body),
        signal: backgroundSignal,
      };

      const response = await fetch(`${API_BASE}${endpoint}`, options);

      return await this.handleResponse<T>(response, { endpoint, options });
    } finally {
      if (!backgroundSignal) loadingEvents.emitStop();
    }
  }

  /**
   * POST with no body that hands back the status and the JSON body instead of throwing, and sends the cookies
   * (`credentials: 'include'`: the OIDC interaction cookie, also when the frontend runs on another origin).
   * An expired access token is renewed like in every other call; a rejected renewal gives status 401.
   */
  async postWithStatus(endpoint: string): Promise<{ status: number; body: Record<string, string | undefined> }> {
    loadingEvents.emitStart();
    try {
      const send = () => fetch(`${API_BASE}${endpoint}`, { method: 'POST', headers: this.getHeaders(), credentials: 'include' });
      const sentToken = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      let response = await send();
      if (response.status === 401 && typeof window !== 'undefined') {
        const result = await renewAfter401(sentToken);
        if (result.status === 'refreshed') response = await send();
        else if (result.status === 'unavailable') throw new Error('Sesiunea nu a putut fi reînnoită acum. Încearcă din nou.');
      }
      let body: Record<string, string | undefined> = {};
      try {
        body = await response.json();
      } catch {
        body = {};
      }
      return { status: response.status, body };
    } finally {
      loadingEvents.emitStop();
    }
  }

  /**
   * A call that hands back the status and the JSON body instead of throwing (for pages that treat 404 as "feature off").
   * An expired access token is renewed like in every other call.
   */
  async requestWithStatus<B = unknown>(method: 'GET' | 'POST' | 'DELETE', endpoint: string, body?: unknown): Promise<{ status: number; body: B }> {
    loadingEvents.emitStart();
    try {
      const send = () => fetch(`${API_BASE}${endpoint}`, {
        method,
        headers: this.getHeaders(),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const sentToken = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      let response = await send();
      if (response.status === 401 && typeof window !== 'undefined') {
        const result = await renewAfter401(sentToken);
        if (result.status === 'refreshed') response = await send();
        else if (result.status === 'unavailable') throw new Error('Sesiunea nu a putut fi reînnoită acum. Încearcă din nou.');
      }
      let parsed = {} as B;
      try {
        parsed = await response.json();
      } catch {
        parsed = {} as B;
      }
      return { status: response.status, body: parsed };
    } finally {
      loadingEvents.emitStop();
    }
  }

  async get<T>(endpoint: string, backgroundSignal?: AbortSignal): Promise<ApiResponse<T>> {
    if (!backgroundSignal) loadingEvents.emitStart();
    try {
      const options: RequestInit = {
        method: 'GET',
        headers: this.getHeaders(),
        signal: backgroundSignal,
      };

      const response = await fetch(`${API_BASE}${endpoint}`, options);

      return await this.handleResponse<T>(response, { endpoint, options });
    } finally {
      if (!backgroundSignal) loadingEvents.emitStop();
    }
  }

  /** Sends a multipart form (file upload). The browser sets the Content-Type with its boundary. */
  async upload<T>(endpoint: string, form: FormData): Promise<ApiResponse<T>> {
    loadingEvents.emitStart();
    try {
      const send = () => {
        const headers = new Headers(this.getHeaders());
        headers.delete('Content-Type');
        return fetch(`${API_BASE}${endpoint}`, { method: 'POST', headers, body: form });
      };
      const sentToken = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      let response = await send();
      if (response.status === 401 && typeof window !== 'undefined') {
        const result = await renewAfter401(sentToken);
        if (result.status === 'refreshed') {
          response = await send();
        } else if (result.status === 'rejected') {
          window.location.href = '/login';
          throw new Error('Session expired');
        } else {
          throw new Error('Sesiunea nu a putut fi reînnoită acum. Încearcă din nou.');
        }
      }
      let data: ApiResponse<T> | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok || !data) {
        throw new Error((data as { message?: string } | null)?.message || 'Încărcarea nu a reușit. Încercați din nou.');
      }
      return data;
    } finally {
      loadingEvents.emitStop();
    }
  }

  async put<T>(endpoint: string, body: unknown): Promise<ApiResponse<T>> {
    loadingEvents.emitStart();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

      const options: RequestInit = {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(body),
        signal: controller.signal,
      };

      try {
        const response = await fetch(`${API_BASE}${endpoint}`, options);
        clearTimeout(timeoutId);
        return await this.handleResponse<T>(response, { endpoint, options });
      } catch (error: any) {
        clearTimeout(timeoutId);
        throw error;
      }
    } finally {
      loadingEvents.emitStop();
    }
  }

  async patch<T>(endpoint: string, body: unknown): Promise<ApiResponse<T>> {
    loadingEvents.emitStart();
    try {
      const options: RequestInit = {
        method: 'PATCH',
        headers: this.getHeaders(),
        body: JSON.stringify(body),
      };

      const response = await fetch(`${API_BASE}${endpoint}`, options);

      return await this.handleResponse<T>(response, { endpoint, options });
    } finally {
      loadingEvents.emitStop();
    }
  }

  async delete<T>(endpoint: string): Promise<ApiResponse<T>> {
    loadingEvents.emitStart();
    try {
      const options: RequestInit = {
        method: 'DELETE',
        headers: this.getHeaders(),
      };

      const response = await fetch(`${API_BASE}${endpoint}`, options);

      return await this.handleResponse<T>(response, { endpoint, options });
    } finally {
      loadingEvents.emitStop();
    }
  }

  async login(email: string, password: string): Promise<ApiResponse<LoginResponse>> {
    return this.post<LoginResponse>('/auth/login', { email, password }, false);
  }

  async getMe(): Promise<ApiResponse<any>> {
    return this.get('/auth/me');
  }
}

export const api = new ApiClient();
