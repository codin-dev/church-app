'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { api, clearStoredTokens } from '@/lib/api';
import { AUTH_LOGOUT_EVENT, endSession, refreshOnce, storeSessionTokens } from '@/lib/authSession';
import { forgetPushOnThisDevice } from '@/lib/pwa/push';
import { User } from '@/types';
import { jwtDecode } from 'jwt-decode';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  hasPermission: (permission: string) => boolean;
  hasRole: (role: string) => boolean;
}

interface JWTPayload {
  userId: number;
  email: string;
  roles: string[];
  permissions: string[];
  exp: number;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Roles and permissions change while someone is signed in; re-read them this often. */
const ACCESS_REFRESH_MS = 60_000;

function userFromToken(token: string): User {
  const decoded = jwtDecode<JWTPayload>(token);
  return { id: decoded.userId, email: decoded.email, roles: decoded.roles, permissions: decoded.permissions };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkAuth();
  }, []);

  // Tokens cleared elsewhere in this tab (a member read, a failed refresh) or in another tab end
  // the session here too; a token renewed by another tab is picked up.
  useEffect(() => {
    const onLogout = () => {
      // Any end of the session, manual or expired: stop this device's notifications for that account.
      forgetPushOnThisDevice();
      setUser(null);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== 'accessToken') return;
      if (!e.newValue) {
        setUser(null);
        return;
      }
      try {
        setUser(userFromToken(e.newValue));
      } catch {
        // Ignore a token that cannot be decoded; the next request will sort it out.
      }
    };
    window.addEventListener(AUTH_LOGOUT_EVENT, onLogout);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(AUTH_LOGOUT_EVENT, onLogout);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Pick up role changes made by an administrator without signing out.
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return;
    const refreshAccess = async () => {
      try {
        const response = await api.getMe();
        const fresh = response.data as Partial<Pick<User, 'roles' | 'permissions'>> | undefined;
        if (response.success && Array.isArray(fresh?.roles) && Array.isArray(fresh?.permissions)) {
          const { roles, permissions } = fresh as Pick<User, 'roles' | 'permissions'>;
          setUser(prev => (prev ? { ...prev, roles, permissions } : prev));
        }
      } catch {
        // Offline or the session ended; the API client handles a finished session.
      }
    };
    // The token just read already carries current access; re-check later and when the tab comes back.
    const timer = setInterval(refreshAccess, ACCESS_REFRESH_MS);
    window.addEventListener('focus', refreshAccess);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshAccess);
    };
  }, [signedIn]);

  const checkAuth = async () => {
    // Clean up old token keys from previous implementations
    if (localStorage.getItem('token')) {
      localStorage.removeItem('token');
      console.log('Removed legacy token key');
    }

    const token = localStorage.getItem('accessToken');
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      // Decode JWT to get user info WITHOUT making an API call
      const decoded = jwtDecode<JWTPayload>(token);

      // Expired or about to expire (within 2 minutes): renew through the app-wide refresh.
      if (decoded.exp - Date.now() / 1000 < 120) {
        const result = await refreshOnce();
        if (result.status === 'refreshed') {
          setUser(userFromToken(result.accessToken));
          return;
        }
        if (result.status === 'rejected') {
          // The session is over and the tokens are already cleared.
          setUser(null);
          return;
        }
        // Refresh unavailable (network, 5xx): keep the session; the next request retries.
        console.error('Token refresh unavailable, keeping the session');
      }

      setUser(userFromToken(token));
    } catch (error) {
      console.error('Token decode failed:', error);
      clearStoredTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login = async (email: string, password: string) => {
    const response = await api.login(email, password);
    if (response.success && response.data) {
      storeSessionTokens(response.data.accessToken, response.data.refreshToken);
      setUser(response.data.user);
    } else {
      throw new Error(response.message || 'Autentificare eșuată');
    }
  };

  const logout = () => {
    void endSession();
    setUser(null);
  };

  // Administrators are never limited, including by permissions added after their role was set up.
  const hasPermission = (permission: string): boolean => {
    if (!user) return false;
    return user.roles.includes('admin') || user.permissions.includes(permission);
  };

  const hasRole = (role: string): boolean => {
    return user?.roles.includes(role) || false;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, hasPermission, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
