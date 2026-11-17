'use client';

import { useState, useEffect } from 'react';
import { Bot, FileLock, Library, FileText, KeyRound, Mail, Music, Package, ShieldCheck, Smartphone, Users, Wrench } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import SettingsLinkCard from '@/components/settings/SettingsLinkCard';
import ModulesSection from '@/components/settings/ModulesSection';
import BrandingSection, { type BrandingValues } from '@/components/settings/BrandingSection';
import TermsSection, { type TermsValues } from '@/components/settings/TermsSection';
import VersionInfo from '@/components/settings/VersionInfo';
import RecoveryKitCard from '@/components/settings/RecoveryKitCard';
import { refreshChurchIdentity } from '@/hooks/useChurchIdentity';
import { getSongsHubStatus } from '@/lib/api/songsHub';
import { interpretStatusReply } from '@/lib/songsHubSettings';

export default function SettingsPage() {
  const { hasPermission, hasRole } = useAuth();
  const [songsHubAvailable, setSongsHubAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [logoVersion, setLogoVersion] = useState('');
  const [storedModules, setStoredModules] = useState<unknown>('');
  const [formData, setFormData] = useState({
    church_name: '',
    church_short_name: '',
    church_locality: '',
    church_primary_color: '',
    church_accent_color: '',
    church_address: '',
    church_email: '',
    church_phone: '',
    term_leader: '',
    term_leader_plural: '',
    membership_commitments: '',
    new_record_days_members: '30',
    new_record_days_inventory: '14',
    new_record_days_songs: '7',
  });

  useEffect(() => {
    loadSettings();
  }, []);

  // The songs hub entry is for administrators, and only when the server has the feature on (it answers 404 otherwise)
  const isAdmin = hasRole('admin');
  useEffect(() => {
    if (!isAdmin) return;
    getSongsHubStatus()
      .then((reply) => setSongsHubAvailable(interpretStatusReply(reply).kind !== 'unavailable'))
      .catch(() => setSongsHubAvailable(false));
  }, [isAdmin]);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const response = await api.get<any>('/settings');
      if (response.success && response.data) {
        setLogoVersion(response.data.church_logo_version || '');
        setStoredModules(response.data.disabled_modules || '');
        setFormData({
          church_name: response.data.church_name || '',
          church_short_name: response.data.church_short_name || '',
          church_locality: response.data.church_locality || '',
          church_primary_color: response.data.church_primary_color || '',
          church_accent_color: response.data.church_accent_color || '',
          church_address: response.data.church_address || '',
          church_email: response.data.church_email || '',
          church_phone: response.data.church_phone || '',
          term_leader: response.data.term_leader || '',
          term_leader_plural: response.data.term_leader_plural || '',
          membership_commitments: response.data.membership_commitments || '',
          new_record_days_members: response.data.new_record_days_members || '30',
          new_record_days_inventory: response.data.new_record_days_inventory || '14',
          new_record_days_songs: response.data.new_record_days_songs || '7',
        });
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');

    try {
      const response = await api.put('/settings', formData);
      if (response.success) {
        refreshChurchIdentity();
        alert('Setările au fost salvate cu succes!');
      }
    } catch (error) {
      setSaveError(error instanceof Error && error.message ? error.message : 'Eroare la salvarea setărilor');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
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
      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Setări Biserică</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label htmlFor="settings-church-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Nume Biserică *
                </label>
                <input id="settings-church-name"
                  type="text"
                  name="church_name"
                  value={formData.church_name}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="settings-church-address" className="block text-sm font-semibold text-slate-800 mb-2">
                  Adresă *
                </label>
                <textarea id="settings-church-address"
                  name="church_address"
                  value={formData.church_address}
                  onChange={handleChange}
                  required
                  rows={3}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label htmlFor="settings-church-email" className="block text-sm font-semibold text-slate-800 mb-2">
                    Email Biserică
                  </label>
                  <input id="settings-church-email"
                    type="email"
                    name="church_email"
                    value={formData.church_email}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="settings-church-phone" className="block text-sm font-semibold text-slate-800 mb-2">
                    Telefon Biserică
                  </label>
                  <input id="settings-church-phone"
                    type="tel"
                    name="church_phone"
                    value={formData.church_phone}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                </div>
              </div>

              <BrandingSection
                values={formData}
                onChange={(name: keyof BrandingValues, value: string) => setFormData((prev) => ({ ...prev, [name]: value }))}
                logoVersion={logoVersion}
                onLogoVersionChange={setLogoVersion}
              />

              <TermsSection
                values={formData}
                onChange={(name: keyof TermsValues, value: string) => setFormData((prev) => ({ ...prev, [name]: value }))}
              />

              <div className="border-t pt-6">
                <h3 className="text-lg font-semibold text-slate-900 mb-4">Evidențiere Înregistrări Noi</h3>
                <p className="text-sm text-slate-600 mb-4">
                  Configurați câte zile să fie evidențiate înregistrările noi în liste (1-90 zile)
                </p>

                <div className="space-y-4">
                  <div>
                    <label htmlFor="settings-new-record-days-members" className="block text-sm font-semibold text-slate-800 mb-2">
                      <Users className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Membri Noi (zile)
                    </label>
                    <input id="settings-new-record-days-members"
                      type="number"
                      name="new_record_days_members"
                      value={formData.new_record_days_members}
                      onChange={handleChange}
                      min="1"
                      max="90"
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Membrii adăugați în ultimele {formData.new_record_days_members} zile vor fi evidențiați cu badge "NOU"
                    </p>
                  </div>

                  <div>
                    <label htmlFor="settings-new-record-days-inventory" className="block text-sm font-semibold text-slate-800 mb-2">
                      <Package className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Inventar Nou (zile)
                    </label>
                    <input id="settings-new-record-days-inventory"
                      type="number"
                      name="new_record_days_inventory"
                      value={formData.new_record_days_inventory}
                      onChange={handleChange}
                      min="1"
                      max="90"
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Obiectele adăugate în ultimele {formData.new_record_days_inventory} zile vor fi evidențiate
                    </p>
                  </div>

                  <div>
                    <label htmlFor="settings-new-record-days-songs" className="block text-sm font-semibold text-slate-800 mb-2">
                      <Music className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Cântări Noi (zile)
                    </label>
                    <input id="settings-new-record-days-songs"
                      type="number"
                      name="new_record_days_songs"
                      value={formData.new_record_days_songs}
                      onChange={handleChange}
                      min="1"
                      max="90"
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Cântările adăugate în ultimele {formData.new_record_days_songs} zile vor fi evidențiate
                    </p>
                  </div>
                </div>
              </div>

              {saveError && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">{saveError}</p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-brand text-white py-3 px-6 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300"
              >
                {saving ? 'Se salvează...' : 'Salvează Setări'}
              </button>
            </form>
          </div>
        </div>

        <div className="space-y-6">
          {hasRole('admin') && <RecoveryKitCard />}

          {hasRole('admin') && <VersionInfo />}

          <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
            <ModulesSection stored={storedModules} />
          </div>

          <SettingsLinkCard href="/dashboard/settings/email" icon={Mail} title="Setări email" description="Configurați Gmail și testați livrarea mesajelor" />

          <SettingsLinkCard href="/dashboard/settings/webauthn" icon={KeyRound} title="Passkeys" description="Configurați autentificarea fără parolă (Touch ID, Face ID, etc.)" />

          <SettingsLinkCard href="/dashboard/settings/sms" icon={Smartphone} title="Setări SMS" description="Configurați provider-ii SMS (Console, Twilio, SMSO)" />

          <SettingsLinkCard href="/dashboard/settings/ai" icon={Bot} title="Configurare AI" description="Provider, model și cheie API pentru asistentul AI" />

          {isAdmin && songsHubAvailable && (
            <SettingsLinkCard href="/dashboard/settings/songs-hub" icon={Library} title="Bibliotecă de cântări" description="Conectați biserica la o bibliotecă de cântări" />
          )}

          <SettingsLinkCard href="/dashboard/settings/legal-documents" icon={FileLock} title="Documente Legale" description="Gestionați politica de confidențialitate și termenii și condițiile" />

          <SettingsLinkCard href="/dashboard/diagnostics" icon={Wrench} title="Diagnostice" description="Verifică integritatea datelor și corectează probleme" />

          {hasPermission('manage_roles') && (
            <SettingsLinkCard href="/dashboard/users" icon={ShieldCheck} title="Utilizatori și acces" description="Gestionează roluri, permisiuni și accesul utilizatorilor" />
          )}

          <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
            <h3 className="font-semibold text-brand-ink mb-2"><FileText className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Informații</h3>
            <ul className="text-sm text-brand-ink space-y-2">
              <li>• Setările se aplică pe toate documentele generate</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
