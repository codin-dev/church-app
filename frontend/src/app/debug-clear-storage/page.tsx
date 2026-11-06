'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function DebugClearStoragePage() {
  const [cleared, setCleared] = useState(false);
  const router = useRouter();

  const handleClearAll = () => {
    // Clear all localStorage
    localStorage.clear();
    setCleared(true);
  };

  const handleClearPasskeyPrompt = () => {
    // Clear only the passkey prompt dismissal
    localStorage.removeItem('webauthn_first_login_prompt_dismissed');
    setCleared(true);
  };

  const handleGoToLogin = () => {
    router.push('/login');
  };

  const viewLocalStorage = () => {
    // Check if we're on the client side
    if (typeof window === 'undefined') {
      return {};
    }

    const items: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) {
        items[key] = localStorage.getItem(key) || '';
      }
    }
    return items;
  };

  const [storage, setStorage] = useState<Record<string, string>>({});

  // Load localStorage only on client side
  useEffect(() => {
    setStorage(viewLocalStorage());
  }, [cleared]);

  return (
    <div className="min-h-screen bg-slate-100 p-4">
      <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-sm p-6 border border-line">
        <h1 className="font-display text-2xl font-semibold mb-4 tracking-tight">🔧 Debug: Clear Storage</h1>

        {cleared && (
          <div className="bg-green-50 border border-green-200 text-green-800 p-4 rounded mb-4">
            ✅ Storage cleared successfully!
          </div>
        )}

        <div className="space-y-4">
          {/* Current localStorage contents */}
          <div className="bg-slate-50 p-4 rounded">
            <h2 className="font-semibold mb-2">Current localStorage:</h2>
            <pre className="text-xs overflow-auto max-h-60 bg-white p-2 rounded border">
              {JSON.stringify(storage, null, 2)}
            </pre>
          </div>

          {/* Action buttons */}
          <div className="space-y-3">
            <button
              onClick={handleClearPasskeyPrompt}
              className="w-full bg-brand text-white py-3 px-4 rounded-xl font-semibold hover:bg-brand-deep"
            >
              Clear Passkey Prompt Dismissal Only
            </button>

            <button
              onClick={handleClearAll}
              className="w-full bg-surface border border-red-200 text-red-700 py-3 px-4 rounded-xl font-semibold hover:bg-red-50"
            >
              ⚠️ Clear ALL localStorage (includes tokens - will logout)
            </button>

            <button
              onClick={handleGoToLogin}
              className="w-full bg-surface border border-line-strong text-slate-800 py-3 px-4 rounded-xl font-semibold hover:bg-slate-50"
            >
              Go to Login
            </button>
          </div>

          {/* Info */}
          <div className="bg-brand-50 border border-brand-200 rounded p-4 text-sm">
            <p className="font-semibold mb-2">ℹ️ What does this do?</p>
            <ul className="space-y-1 text-brand-ink">
              <li>• <strong>Clear Passkey Prompt:</strong> Removes the flag that prevents the first-login passkey modal from showing</li>
              <li>• <strong>Clear ALL:</strong> Removes all data including auth tokens (you'll be logged out)</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
