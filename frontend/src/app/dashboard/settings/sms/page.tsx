'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  smsSettingsApi,
  SMSSettings,
  SMSProviderType,
  TwilioConfig,
  SMSOConfig,
} from '@/lib/api/smsSettings';
import styles from './sms.module.css';
import { CircleCheck, CircleX, Eye, EyeOff, RefreshCw, TriangleAlert } from 'lucide-react';

export default function SMSSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<SMSProviderType>('console');
  const [providers, setProviders] = useState<SMSSettings[]>([]);
  const [activeProvider, setActiveProvider] = useState<SMSSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);

  // Form states
  const [twilioConfig, setTwilioConfig] = useState<TwilioConfig>({
    accountSid: '',
    authToken: '',
    phoneNumber: '',
  });

  const [smsoConfig, setSMSOConfig] = useState<SMSOConfig>({
    apiKey: '',
    senderId: '',
  });

  const [twilioTokenSaved, setTwilioTokenSaved] = useState(false);
  const [smsoKeySaved, setSmsoKeySaved] = useState(false);
  const [showTwilioToken, setShowTwilioToken] = useState(false);
  const [showSMSOKey, setShowSMSOKey] = useState(false);

  useEffect(() => {
    loadProviders();
  }, []);

  const loadProviders = async () => {
    setLoading(true);
    try {
      const [allProviders, active] = await Promise.all([
        smsSettingsApi.getAll(),
        smsSettingsApi.getActive(),
      ]);

      setProviders(allProviders);
      setActiveProvider(active);

      // Pre-populate form data
      const twilioProvider = allProviders.find((p) => p.provider === 'twilio');
      if (twilioProvider && twilioProvider.config.accountSid !== undefined) {
        const { accountSid = '', phoneNumber = '' } = twilioProvider.config;
        setTwilioConfig({ accountSid, authToken: '', phoneNumber });
      }
      setTwilioTokenSaved(twilioProvider?.config.authToken_set === true);

      const smsoProvider = allProviders.find((p) => p.provider === 'smso');
      if (smsoProvider && smsoProvider.config.senderId !== undefined) {
        setSMSOConfig({ apiKey: '', senderId: smsoProvider.config.senderId ?? '' });
      }
      setSmsoKeySaved(smsoProvider?.config.apiKey_set === true);

      // Set active tab to current provider
      if (active) {
        setActiveTab(active.provider);
      }

      // Load balance if SMSO is active
      if (active?.provider === 'smso') {
        loadBalance();
      }
    } catch (error) {
      console.error('Failed to load providers:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadBalance = async () => {
    setLoadingBalance(true);
    try {
      const balanceData = await smsSettingsApi.getBalance();
      setBalance(balanceData.credit);
    } catch (error) {
      console.error('Failed to load balance:', error);
      setBalance(null);
    } finally {
      setLoadingBalance(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);

    try {
      let config: any;
      if (activeTab === 'console') {
        config = {};
      } else if (activeTab === 'twilio') {
        config = twilioConfig;
      } else {
        config = smsoConfig;
      }

      const result = await smsSettingsApi.testConnection(activeTab, config);
      setTestResult(result);
    } catch (error: any) {
      setTestResult({ success: false, message: error.message || 'Eroare la testarea conexiunii' });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAndActivate = async () => {
    setSaving(true);
    setTestResult(null);

    try {
      const provider = providers.find((p) => p.provider === activeTab);

      let config: any;
      if (activeTab === 'console') {
        config = {};
      } else if (activeTab === 'twilio') {
        config = twilioConfig;
      } else {
        config = smsoConfig;
      }

      if (provider) {
        // Update existing provider
        await smsSettingsApi.update(provider.id, { config });

        // Activate with timeout (15 seconds max)
        const activatePromise = smsSettingsApi.activate(provider.id);
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Timeout: Activarea a durat prea mult')), 15000)
        );

        await Promise.race([activatePromise, timeoutPromise]);
      } else {
        // Create new provider
        const newProvider = await smsSettingsApi.create({ provider: activeTab, config });

        // Activate with timeout
        const activatePromise = smsSettingsApi.activate(newProvider.id);
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Timeout: Activarea a durat prea mult')), 15000)
        );

        await Promise.race([activatePromise, timeoutPromise]);
      }

      notify.success(`Provider ${activeTab} activat cu succes!`);
      await loadProviders();
    } catch (error: any) {
      console.error('Activation error:', error);
      notify.error(`Eroare: ${error.message || 'Nu am putut activa furnizorul'}`);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link href="/dashboard/settings" className="text-brand-ink hover:underline">
          ← Înapoi la Setări
        </Link>
      </div>

      <h1 className="font-display text-3xl font-semibold text-ink mb-2 tracking-tight">Setări SMS</h1>
      <p className="text-slate-600 mb-6">
        Configurați provider-ul SMS folosit pentru trimiterea codurilor de verificare
      </p>

      {/* Active Provider Badge */}
      {activeProvider && (
        <div className="mb-6 bg-green-50 border border-green-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-sm font-medium text-green-800">Provider Activ:</span>
              <span className="ml-2 text-lg font-bold text-green-900">
                {activeProvider.provider.toUpperCase()}
              </span>
            </div>
            {activeProvider.provider === 'smso' && balance !== null && (
              <div className="text-right">
                <span className="text-sm text-green-700">Balanță:</span>
                <span className="ml-2 text-lg font-bold text-green-900">
                  {(balance / 100).toFixed(2)} €
                </span>
                <button
                  onClick={loadBalance}
                  aria-label="Actualizează soldul"
                  disabled={loadingBalance}
                  className="ml-2 text-brand-ink hover:text-brand-deep text-sm"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingBalance ? 'animate-spin' : ''}`} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${activeTab === 'console' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('console')}
        >
          Console
          {activeProvider?.provider === 'console' && <span className={styles.activeBadge}>●</span>}
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'twilio' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('twilio')}
        >
          Twilio
          {activeProvider?.provider === 'twilio' && <span className={styles.activeBadge}>●</span>}
        </button>
        <button
          className={`${styles.tab} ${activeTab === 'smso' ? styles.tabActive : ''}`}
          onClick={() => setActiveTab('smso')}
        >
          SMSO
          {activeProvider?.provider === 'smso' && <span className={styles.activeBadge}>●</span>}
        </button>
      </div>

      {/* Tab Content */}
      <div className="bg-white rounded-2xl shadow-sm p-6 mt-4 border border-line">
        {/* Console Tab */}
        {activeTab === 'console' && (
          <div>
            <h2 className="text-2xl font-semibold mb-4">Console Mode (Development)</h2>
            <p className="text-slate-600 mb-6">
              În modul console, SMS-urile nu sunt trimise efectiv, ci sunt afișate în consola
              serverului. Acest mod este recomandat pentru development și testing.
            </p>
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
              <p className="text-sm text-yellow-800">
                <TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /><strong>Atenție:</strong> Nu folosiți acest mod în producție! SMS-urile nu vor
                fi trimise utilizatorilor.
              </p>
            </div>
          </div>
        )}

        {/* Twilio Tab */}
        {activeTab === 'twilio' && (
          <div>
            <h2 className="text-2xl font-semibold mb-4">Configurare Twilio</h2>
            <p className="text-slate-600 mb-6">
              Obțineți credențialele de la{' '}
              <a
                href="https://console.twilio.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-ink hover:underline"
              >
                Twilio Console
              </a>
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Account SID *
                </label>
                <input
                  type="text"
                  value={twilioConfig.accountSid}
                  onChange={(e) =>
                    setTwilioConfig({ ...twilioConfig, accountSid: e.target.value })
                  }
                  placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Auth Token {twilioTokenSaved ? '' : '*'}
                </label>
                <div className="relative">
                  <input
                    type={showTwilioToken ? 'text' : 'password'}
                    value={twilioConfig.authToken}
                    onChange={(e) =>
                      setTwilioConfig({ ...twilioConfig, authToken: e.target.value })
                    }
                    placeholder={twilioTokenSaved ? 'Valoarea este salvată' : ''}
                    autoComplete="off"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTwilioToken(!showTwilioToken)}
                    aria-label={showTwilioToken ? 'Ascunde token-ul' : 'Arată token-ul'}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-500"
                  >
                    {showTwilioToken ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
                {twilioTokenSaved && (
                  <p className="mt-1 text-sm text-slate-500">O valoare este salvată. Lăsați câmpul gol ca să o păstrați sau scrieți una nouă ca s-o înlocuiți.</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  value={twilioConfig.phoneNumber}
                  onChange={(e) =>
                    setTwilioConfig({ ...twilioConfig, phoneNumber: e.target.value })
                  }
                  placeholder="+1234567890"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
                <p className="mt-1 text-sm text-slate-500">Format E.164: +40XXXXXXXXX</p>
              </div>
            </div>
          </div>
        )}

        {/* SMSO Tab */}
        {activeTab === 'smso' && (
          <div>
            <h2 className="text-2xl font-semibold mb-4">Configurare SMSO</h2>
            <p className="text-slate-600 mb-6">
              Obțineți API key-ul de la{' '}
              <a
                href="https://app.smso.ro/developers/api"
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-ink hover:underline"
              >
                SMSO Developer Portal
              </a>
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">API Key{smsoKeySaved ? '' : ' *'}</label>
                <div className="relative">
                  <input
                    type={showSMSOKey ? 'text' : 'password'}
                    value={smsoConfig.apiKey}
                    onChange={(e) => setSMSOConfig({ ...smsoConfig, apiKey: e.target.value })}
                    placeholder={smsoKeySaved ? 'Valoarea este salvată' : ''}
                    autoComplete="off"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSMSOKey(!showSMSOKey)}
                    aria-label={showSMSOKey ? 'Ascunde cheia' : 'Arată cheia'}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-500"
                  >
                    {showSMSOKey ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
                {smsoKeySaved && (
                  <p className="mt-1 text-sm text-slate-500">O valoare este salvată. Lăsați câmpul gol ca să o păstrați sau scrieți una nouă ca s-o înlocuiți.</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Sender ID *
                </label>
                <input
                  type="text"
                  value={smsoConfig.senderId}
                  onChange={(e) => setSMSOConfig({ ...smsoConfig, senderId: e.target.value })}
                  placeholder="12345"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
                <p className="mt-1 text-sm text-slate-500">
                  ID-ul sender-ului aprobat în contul SMSO
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Test Result */}
        {testResult && (
          <div
            className={`mt-6 p-4 rounded-lg ${
              testResult.success
                ? 'bg-green-50 border border-green-200 text-green-800'
                : 'bg-red-50 border border-red-200 text-red-800'
            }`}
          >
            <p className="flex items-center gap-1.5 font-medium">{testResult.success ? <CircleCheck className="h-4 w-4" aria-hidden="true" /> : <CircleX className="h-4 w-4" aria-hidden="true" />}{testResult.success ? 'Success' : 'Error'}</p>
            <p className="text-sm mt-1">{testResult.message}</p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-4 mt-6">
          <button
            onClick={handleTestConnection}
            disabled={testing}
            className="px-6 py-2 border border-brand text-brand-ink rounded-xl hover:bg-brand-50 disabled:opacity-50 min-h-12"
          >
            {testing ? 'Se testează...' : 'Test Conexiune'}
          </button>

          <button
            onClick={handleSaveAndActivate}
            disabled={saving}
            className="px-6 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:opacity-50 min-h-12"
          >
            {saving ? 'Se salvează...' : 'Salvează și Activează'}
          </button>
        </div>
      </div>
    </div>
  );
}
