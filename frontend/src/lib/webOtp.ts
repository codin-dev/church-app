import { useEffect, useRef } from 'react';

/**
 * Reads the code from the SMS where the browser supports it (Chrome on Android, WebOTP):
 * the message ends with "@<site> #<code>", and the person only confirms in a system prompt.
 * Elsewhere nothing happens and the code is typed or filled by the keyboard as usual.
 */
export function useWebOtp(active: boolean, onCode: (code: string) => void): void {
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !('OTPCredential' in window)) return;
    const controller = new AbortController();
    navigator.credentials
      .get({ otp: { transport: ['sms'] }, signal: controller.signal } as CredentialRequestOptions)
      .then(credential => {
        const code = (credential as unknown as { code?: string } | null)?.code;
        if (code && /^\d{6}$/.test(code)) onCodeRef.current(code);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [active]);
}
