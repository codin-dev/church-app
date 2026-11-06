import { useState, useEffect } from 'react';
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
} from '@simplewebauthn/types';
import { api } from '@/lib/api';

// WebAuthn configuration from backend
export interface WebAuthnConfig {
  enabled: boolean;
  platformAuthenticators: boolean; // Touch ID, Face ID, Windows Hello
  hybridAuthenticators: boolean; // QR + phone
  conditionalUI: boolean; // Autofill support
  firstLoginPrompt: boolean; // Show modal after first login
  userVerification: 'required' | 'preferred' | 'discouraged';
}

const DISABLED_CONFIG: WebAuthnConfig = {
  enabled: false,
  platformAuthenticators: false,
  hybridAuthenticators: false,
  conditionalUI: false,
  firstLoginPrompt: false,
  userVerification: 'preferred',
};

// Credential info returned from backend
export interface WebAuthnCredential {
  id: number;
  credentialId: string;
  deviceName?: string;
  transports?: string[];
  lastUsedAt?: string;
  backupEligible: boolean;
  backupState: boolean;
  createdAt: string;
}

export const useWebAuthn = () => {
  const [config, setConfig] = useState<WebAuthnConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load configuration on mount
  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const response = await api.get<WebAuthnConfig>('/auth/webauthn/config');
      if (response.success && response.data) {
        setConfig(response.data);
      } else {
        setConfig(DISABLED_CONFIG);
      }
    } catch (err) {
      // A config that cannot be loaded (503 during the first-run setup) means passkeys are off
      setConfig(DISABLED_CONFIG);
      console.error('Failed to load WebAuthn config:', err);
      setError('Nu s-a putut încărca configurația WebAuthn');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Check if browser supports WebAuthn
   */
  const isBrowserSupported = (): boolean => {
    // Called during render, so it must not touch `window` on the server
    return typeof window !== 'undefined' && Boolean(window.PublicKeyCredential);
  };

  /**
   * Check if WebAuthn is available (browser support + server config)
   */
  const isAvailable = (): boolean => {
    return isBrowserSupported() && config?.enabled === true;
  };

  /**
   * Check if platform authenticators are available
   */
  const isPlatformAuthAvailable = (): boolean => {
    return config?.platformAuthenticators === true;
  };

  /**
   * Check if hybrid authenticators are available
   */
  const isHybridAuthAvailable = (): boolean => {
    return config?.hybridAuthenticators === true;
  };

  /**
   * Check if conditional UI (autofill) is available
   */
  const isConditionalUIAvailable = (): boolean => {
    return config?.conditionalUI === true;
  };

  /**
   * Register a new passkey for the current user
   */
  const register = async (deviceName?: string): Promise<{ success: boolean; credentialId?: string }> => {
    if (!isAvailable()) {
      throw new Error('WebAuthn nu este disponibil');
    }

    setError(null);

    try {
      // Get registration options from backend
      const optionsResponse = await api.post<PublicKeyCredentialCreationOptionsJSON>(
        '/auth/webauthn/register/options',
        {}
      );

      if (!optionsResponse.success || !optionsResponse.data) {
        throw new Error('Nu s-au putut obține opțiunile de înregistrare');
      }

      // Start registration ceremony (browser prompt)
      let credential: RegistrationResponseJSON;
      try {
        credential = await startRegistration(optionsResponse.data);
      } catch (err: any) {
        // User cancelled or error occurred
        if (err.name === 'NotAllowedError') {
          throw new Error('Înregistrare anulată de utilizator');
        }
        throw new Error(`Eroare la înregistrare: ${err.message}`);
      }

      // Verify credential with backend
      const verifyResponse = await api.post<{ verified: boolean; credentialId: string }>(
        '/auth/webauthn/register/verify',
        {
          credential,
          deviceName: deviceName || 'Unnamed Device',
        }
      );

      if (!verifyResponse.success || !verifyResponse.data?.verified) {
        throw new Error('Verificare credential eșuată');
      }

      return {
        success: true,
        credentialId: verifyResponse.data.credentialId,
      };
    } catch (err: any) {
      const errorMessage = err.message || 'Eroare la înregistrarea passkey-ului';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  };

  /**
   * Authenticate with passkey (for login)
   */
  const authenticate = async (
    email?: string,
    useConditionalUI = false
  ): Promise<{
    success: boolean;
    accessToken?: string;
    refreshToken?: string;
    user?: any;
  }> => {
    if (!isAvailable()) {
      throw new Error('WebAuthn nu este disponibil');
    }

    if (useConditionalUI && !isConditionalUIAvailable()) {
      throw new Error('Conditional UI nu este disponibil');
    }

    setError(null);

    try {
      // Get authentication options from backend
      const optionsResponse = await api.post<PublicKeyCredentialRequestOptionsJSON>(
        '/auth/webauthn/login/options',
        {
          email,
          allowConditionalUI: useConditionalUI,
        }
      );

      if (!optionsResponse.success || !optionsResponse.data) {
        throw new Error('Nu s-au putut obține opțiunile de autentificare');
      }

      // Start authentication ceremony (browser prompt)
      let credential: AuthenticationResponseJSON;
      try {
        credential = await startAuthentication(optionsResponse.data, useConditionalUI);
      } catch (err: any) {
        // User cancelled or error occurred
        if (err.name === 'NotAllowedError') {
          throw new Error('Autentificare anulată de utilizator');
        }
        throw new Error(`Eroare la autentificare: ${err.message}`);
      }

      // Verify authentication with backend
      const verifyResponse = await api.post<{
        accessToken: string;
        refreshToken: string;
        user: any;
      }>('/auth/webauthn/login/verify', {
        credential,
      });

      if (!verifyResponse.success || !verifyResponse.data) {
        throw new Error('Verificare autentificare eșuată');
      }

      return {
        success: true,
        accessToken: verifyResponse.data.accessToken,
        refreshToken: verifyResponse.data.refreshToken,
        user: verifyResponse.data.user,
      };
    } catch (err: any) {
      const errorMessage = err.message || 'Eroare la autentificarea cu passkey';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  };

  /**
   * List all registered credentials for current user
   */
  const listCredentials = async (): Promise<WebAuthnCredential[]> => {
    try {
      const response = await api.get<WebAuthnCredential[]>('/auth/webauthn/credentials');
      if (response.success && response.data) {
        return response.data;
      }
      return [];
    } catch (err) {
      console.error('Failed to list credentials:', err);
      return [];
    }
  };

  /**
   * Delete a credential
   */
  const deleteCredential = async (credentialId: number): Promise<void> => {
    try {
      const response = await api.delete(`/auth/webauthn/credentials/${credentialId}`);
      if (!response.success) {
        throw new Error('Nu s-a putut șterge credential-ul');
      }
    } catch (err: any) {
      const errorMessage = err.message || 'Eroare la ștergerea credential-ului';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  };

  /**
   * Rename a credential
   */
  const renameCredential = async (credentialId: number, deviceName: string): Promise<void> => {
    try {
      const response = await api.put(`/auth/webauthn/credentials/${credentialId}`, {
        deviceName,
      });
      if (!response.success) {
        throw new Error('Nu s-a putut redenumi credential-ul');
      }
    } catch (err: any) {
      const errorMessage = err.message || 'Eroare la redenumirea credential-ului';
      setError(errorMessage);
      throw new Error(errorMessage);
    }
  };

  return {
    config,
    loading,
    error,
    isBrowserSupported,
    isAvailable,
    isPlatformAuthAvailable,
    isHybridAuthAvailable,
    isConditionalUIAvailable,
    register,
    authenticate,
    listCredentials,
    deleteCredential,
    renameCredential,
  };
};
