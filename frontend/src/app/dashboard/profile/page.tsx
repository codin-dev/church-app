'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { confirmAction, notify, requestDeviceName } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { endSession, storeSessionTokens } from '@/lib/authSession';
import { isValidE164, normalizeRomanianPhone, getPhoneValidationError } from '@/lib/phoneValidator';
import { useWebAuthn, type WebAuthnCredential } from '@/hooks/useWebAuthn';
import { PushNotificationsSection } from '@/components/pwa/PushNotificationsSection';
import NotificationPreferencesSection from '@/components/notifications/NotificationPreferencesSection';
import { Cloud, KeyRound, Pencil, QrCode, ShieldCheck, Smartphone, Trash2, type LucideIcon } from 'lucide-react';

interface MemberProfile {
  id: number;
  fullName: string;
  email: string;
  phoneNumber: string;
  address: string;
  addressCity: string;
  addressStreet: string;
  addressStreetNo: string;
  addressBlockNo: string;
  addressStairway: string;
  addressFloor: number | null;
  addressAppartmentNo: number | null;
  birthDate: string;
  gender: string;
  maritalStatus: string;
  occupation: string;
  memberSince: string;
  registeredAt: string | null;
  membershipStatus: string;
  notes: string;
  families: Array<{ family_id: number; family_name: string }>;
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    phoneNumber: '',
    addressCity: '',
    addressStreet: '',
    addressStreetNo: '',
  });

  // Change Password State
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [passwordData, setPasswordData] = useState({
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // WebAuthn / Passkeys State
  const {
    config: webAuthnConfig,
    isAvailable: isWebAuthnAvailable,
    register: registerPasskey,
    listCredentials,
    deleteCredential,
    renameCredential,
  } = useWebAuthn();
  const [passkeys, setPasskeys] = useState<WebAuthnCredential[]>([]);
  const [loadingPasskeys, setLoadingPasskeys] = useState(false);
  const [addingPasskey, setAddingPasskey] = useState(false);

  useEffect(() => {
    loadProfile();
  }, []);

  useEffect(() => {
    if (webAuthnConfig?.enabled) {
      loadPasskeys();
    }
  }, [webAuthnConfig?.enabled]);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const response = await api.get<MemberProfile>('/profile/me');
      if (response.success && response.data) {
        setProfile(response.data);
        setFormData({
          phoneNumber: response.data.phoneNumber || '',
          addressCity: response.data.addressCity || '',
          addressStreet: response.data.addressStreet || '',
          addressStreetNo: response.data.addressStreetNo || '',
        });
      }
    } catch (error) {
      console.error('Error loading profile:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    // Validate and normalize phone number
    if (formData.phoneNumber) {
      if (!isValidE164(formData.phoneNumber)) {
        const normalized = normalizeRomanianPhone(formData.phoneNumber);
        if (normalized) {
          // Auto-correct the phone number
          setFormData(prev => ({ ...prev, phoneNumber: normalized }));
          setPhoneError(null);
        } else {
          setPhoneError('Format invalid. Folosiți formatul: +40XXXXXXXXX');
          return;
        }
      }
    }

    setSaving(true);
    try {
      const response = await api.put('/profile/me', formData);
      if (response.success) {
        await loadProfile();
        setEditing(false);
        setPhoneError(null);
      }
    } catch (error) {
      console.error('Error saving profile:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setFormData({
      phoneNumber: profile?.phoneNumber || '',
      addressCity: profile?.addressCity || '',
      addressStreet: profile?.addressStreet || '',
      addressStreetNo: profile?.addressStreetNo || '',
    });
    setPhoneError(null);
    setEditing(false);
  };

  // Validate phone on blur
  const handlePhoneBlur = () => {
    if (formData.phoneNumber) {
      const error = getPhoneValidationError(formData.phoneNumber);
      setPhoneError(error);
    }
  };

  // Clear phone error when typing
  const handlePhoneChange = (value: string) => {
    setPhoneError(null);
    setFormData({ ...formData, phoneNumber: value });
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ro-RO', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-800';
      case 'inactive':
        return 'bg-slate-100 text-slate-800';
      default:
        return 'bg-brand-100 text-brand-ink';
    }
  };

  const translateMaritalStatus = (status: string) => {
    const translations: Record<string, string> = {
      single: 'Necăsătorit/ă',
      married: 'Căsătorit/ă',
      divorced: 'Divorțat/ă',
      widowed: 'Văduv/ă',
    };
    return translations[status] || status;
  };

  const translateFamilyRole = (role: string) => {
    const translations: Record<string, string> = {
      head: 'Cap de familie',
      spouse: 'Soț/Soție',
      child: 'Copil',
      other: 'Altul',
    };
    return translations[role] || role;
  };

  const validatePassword = (password: string): string | null => {
    if (password.length < 8) {
      return 'Parola trebuie să aibă minim 8 caractere';
    }
    if (!/[A-Z]/.test(password)) {
      return 'Parola trebuie să conțină cel puțin o literă mare';
    }
    if (!/[0-9]/.test(password)) {
      return 'Parola trebuie să conțină cel puțin o cifră';
    }
    return null;
  };

  const handleChangePassword = async () => {
    setPasswordError('');
    setPasswordSuccess(false);

    // Validations
    if (!passwordData.oldPassword || !passwordData.newPassword || !passwordData.confirmPassword) {
      setPasswordError('Toate câmpurile sunt obligatorii');
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordError('Parolele noi nu se potrivesc');
      return;
    }

    const validationError = validatePassword(passwordData.newPassword);
    if (validationError) {
      setPasswordError(validationError);
      return;
    }

    setChangingPassword(true);

    try {
      const response = await api.post('/auth/change-password', {
        oldPassword: passwordData.oldPassword,
        newPassword: passwordData.newPassword,
      });

      if (response.success) {
        // The other sessions were ended; this device continues with the tokens the server just issued
        const tokens = response.data as { accessToken?: string; refreshToken?: string } | undefined;
        if (tokens?.accessToken && tokens.refreshToken) storeSessionTokens(tokens.accessToken, tokens.refreshToken);
        setPasswordSuccess(true);
        setPasswordData({ oldPassword: '', newPassword: '', confirmPassword: '' });
        setShowPasswordForm(false);

        // Show logout confirmation modal
        setShowLogoutConfirm(true);
      }
    } catch (error: any) {
      setPasswordError(error.response?.data?.message || 'Eroare la schimbarea parolei');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    await endSession();
    window.location.href = '/login';
  };

  // Passkey management functions
  const loadPasskeys = async () => {
    setLoadingPasskeys(true);
    try {
      const credentials = await listCredentials();
      setPasskeys(credentials);
    } catch (error) {
      console.error('Failed to load passkeys:', error);
    } finally {
      setLoadingPasskeys(false);
    }
  };

  const handleAddPasskey = async () => {
    const deviceName = await requestDeviceName();
    if (!deviceName) return;

    setAddingPasskey(true);
    try {
      await registerPasskey(deviceName);
      notify.success('Cheia de acces a fost adăugată.');
      await loadPasskeys();
    } catch (error: any) {
      notify.error(`Eroare: ${error.message}`);
    } finally {
      setAddingPasskey(false);
    }
  };

  const handleRenamePasskey = async (id: number, currentName: string) => {
    const newName = await requestDeviceName(currentName);
    if (!newName || newName === currentName) return;

    try {
      await renameCredential(id, newName);
      notify.success('Dispozitiv redenumit.');
      await loadPasskeys();
    } catch (error: any) {
      notify.error(`Eroare: ${error.message}`);
    }
  };

  const handleDeletePasskey = async (id: number, deviceName: string) => {
    const confirmed = await confirmAction('Ștergi cheia de acces?', `Nu vei mai putea folosi cheia de pe „${deviceName}” pentru a te autentifica. Celelalte chei rămân active.`, 'Șterge cheia', true);
    if (!confirmed) return;

    try {
      await deleteCredential(id);
      notify.success('Cheia de acces a fost ștearsă.');
      await loadPasskeys();
    } catch (error: any) {
      notify.error(`Eroare: ${error.message}`);
    }
  };

  const getDeviceIcon = (transports?: string[]): LucideIcon => {
    if (!transports || transports.length === 0) return KeyRound;
    if (transports.includes('internal')) return Smartphone; // Phone/tablet biometrics
    if (transports.includes('usb')) return ShieldCheck; // USB security key
    if (transports.includes('hybrid')) return QrCode; // Hybrid (QR + phone)
    return KeyRound;
  };

  const formatPasskeyDate = (dateString?: string) => {
    if (!dateString) return 'Niciodată';
    return new Date(dateString).toLocaleDateString('ro-RO', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-slate-600">Se încarcă...</div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-slate-600">Nu s-a găsit profilul</div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="bg-white rounded-2xl shadow-md overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-focus to-indigo-600 px-6 py-8 text-white">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h1 className="font-display text-3xl font-semibold tracking-tight">{profile.fullName}</h1>
              {(profile.memberSince || profile.registeredAt) && (
                <p className="text-brand-100 mt-2">
                  Membru din {formatDate(profile.memberSince || profile.registeredAt || '')}
                </p>
              )}
            </div>
            <div>
              <span className={`px-4 py-2 rounded-full text-sm font-semibold ${getStatusColor(profile.membershipStatus)}`}>
                {profile.membershipStatus === 'active' ? 'Activ' : 'Inactiv'}
              </span>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-6">
          {/* Editable Information */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-slate-900">Informații de Contact</h2>
              {!editing ? (
                <button
                  onClick={() => setEditing(true)}
                  className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep transition min-h-12"
                >
                  Editează
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={handleCancel}
                    disabled={saving}
                    className="px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 transition disabled:opacity-50 min-h-12"
                  >
                    Anulează
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep transition disabled:opacity-50 min-h-12"
                  >
                    {saving ? 'Se salvează...' : 'Salvează'}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">Email</label>
                <p className="text-slate-900">{profile.email || 'Nu este setat'}</p>
                <p className="text-xs text-slate-500 mt-1">Email-ul nu poate fi modificat</p>
              </div>

              <div>
                <label htmlFor="profile-phoneNumber" className="block text-sm font-semibold text-slate-800 mb-2">Telefon</label>
                {editing ? (
                  <>
                    <input id="profile-phoneNumber"
                      type="tel"
                      value={formData.phoneNumber}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      onBlur={handlePhoneBlur}
                      placeholder="+40712345678"
                      className={`w-full px-4 py-3 border rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 ${
                        phoneError ? 'border-red-500' : 'border-slate-300'
                      } focus:outline-none`}
                    />
                    {phoneError && (
                      <p className="mt-1 text-sm text-red-600">{phoneError}</p>
                    )}
                    <p className="mt-1 text-xs text-slate-500">
                      Format internațional: +40XXXXXXXXX
                    </p>
                  </>
                ) : (
                  <p className="text-slate-900">{profile.phoneNumber || 'Nu este setat'}</p>
                )}
              </div>

              <div className="md:col-span-2">
                <label htmlFor="profile-addressCity" className="block text-sm font-semibold text-slate-800 mb-2">Oraș</label>
                {editing ? (
                  <input id="profile-addressCity"
                    type="text"
                    value={formData.addressCity}
                    onChange={(e) => setFormData({ ...formData, addressCity: e.target.value })}
                    placeholder="ex: București"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                ) : (
                  <p className="text-slate-900">{profile.addressCity || 'Nu este setat'}</p>
                )}
              </div>

              <div>
                <label htmlFor="profile-addressStreet" className="block text-sm font-semibold text-slate-800 mb-2">Stradă</label>
                {editing ? (
                  <input id="profile-addressStreet"
                    type="text"
                    value={formData.addressStreet}
                    onChange={(e) => setFormData({ ...formData, addressStreet: e.target.value })}
                    placeholder="ex: Str. Victoriei"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                ) : (
                  <p className="text-slate-900">{profile.addressStreet || 'Nu este setată'}</p>
                )}
              </div>

              <div>
                <label htmlFor="profile-addressStreetNo" className="block text-sm font-semibold text-slate-800 mb-2">Număr</label>
                {editing ? (
                  <input id="profile-addressStreetNo"
                    type="text"
                    value={formData.addressStreetNo}
                    onChange={(e) => setFormData({ ...formData, addressStreetNo: e.target.value })}
                    placeholder="ex: 25A"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                ) : (
                  <p className="text-slate-900">{profile.addressStreetNo || 'Nu este setat'}</p>
                )}
              </div>

            </div>
          </div>

          {/* Change Password Section */}
          <div className="mb-8 border-t pt-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-slate-900">Schimbă Parola</h2>
              {!showPasswordForm && (
                <button
                  onClick={() => setShowPasswordForm(true)}
                  className="px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 transition min-h-12"
                >
                  Schimbă Parola
                </button>
              )}
            </div>

            {showPasswordForm && (
              <div className="bg-slate-50 p-6 rounded-lg">
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-2">
                      Parola Actuală *
                    </label>
                    <input
                      type="password"
                      value={passwordData.oldPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, oldPassword: e.target.value })}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-2">
                      Parolă Nouă *
                    </label>
                    <input
                      type="password"
                      value={passwordData.newPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    />
                    <p className="text-xs text-slate-500 mt-1">
                      Minim 8 caractere, o literă mare și o cifră
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-800 mb-2">
                      Confirmă Parola Nouă *
                    </label>
                    <input
                      type="password"
                      value={passwordData.confirmPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    />
                  </div>

                  {passwordError && (
                    <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-lg text-sm">
                      {passwordError}
                    </div>
                  )}

                  {passwordSuccess && (
                    <div className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg text-sm">
                      Parola a fost schimbată cu succes!
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      onClick={handleChangePassword}
                      disabled={changingPassword}
                      className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep transition disabled:opacity-50 min-h-12"
                    >
                      {changingPassword ? 'Se schimbă...' : 'Schimbă Parola'}
                    </button>
                    <button
                      onClick={() => {
                        setShowPasswordForm(false);
                        setPasswordData({ oldPassword: '', newPassword: '', confirmPassword: '' });
                        setPasswordError('');
                        setPasswordSuccess(false);
                      }}
                      disabled={changingPassword}
                      className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition disabled:opacity-50 min-h-12"
                    >
                      Anulează
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <NotificationPreferencesSection />

          <PushNotificationsSection />

          {/* Passkeys / WebAuthn Section */}
          {isWebAuthnAvailable() && (
            <div className="mb-8 border-t pt-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">Passkeys</h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Autentificare fără parolă folosind biometrie sau security keys
                  </p>
                </div>
                {passkeys.length > 0 && (
                  <button
                    onClick={handleAddPasskey}
                    disabled={addingPasskey}
                    className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep transition disabled:opacity-50 min-h-12"
                  >
                    {addingPasskey ? 'Se adaugă...' : '+ Adaugă Passkey'}
                  </button>
                )}
              </div>

              {/* Info despre metode disponibile */}
              {webAuthnConfig && (
                <div className="mb-4 text-sm text-slate-600 bg-brand-50 p-3 rounded-lg">
                  <span className="font-medium">Metode disponibile:</span>
                  {webAuthnConfig.platformAuthenticators && <span> Touch ID / Face ID / Windows Hello</span>}
                  {webAuthnConfig.platformAuthenticators && webAuthnConfig.hybridAuthenticators && <span> ·</span>}
                  {webAuthnConfig.hybridAuthenticators && <span> Telefon (QR code)</span>}
                </div>
              )}

              {loadingPasskeys ? (
                <div className="text-center py-8 text-slate-500">Se încarcă passkeys...</div>
              ) : passkeys.length === 0 ? (
                <div className="bg-slate-50 rounded-lg p-8 text-center">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-ink"><KeyRound className="h-7 w-7" aria-hidden="true" /></div>
                  <h3 className="text-lg font-semibold text-slate-900 mb-2">
                    Nu aveți passkeys configurate
                  </h3>
                  <p className="text-slate-600 mb-6">
                    Adăugați un passkey pentru a vă autentifica rapid și sigur fără parolă
                  </p>
                  <button
                    onClick={handleAddPasskey}
                    disabled={addingPasskey}
                    className="bg-brand text-white px-6 py-3 rounded-xl hover:bg-brand-deep transition disabled:opacity-50"
                  >
                    {addingPasskey ? 'Se adaugă...' : 'Adaugă Primul Passkey'}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {passkeys.map((passkey) => (
                    <div
                      key={passkey.id}
                      className="flex items-center justify-between p-4 bg-slate-50 rounded-lg hover:bg-slate-100 transition"
                    >
                      <div className="flex items-center gap-4 flex-1">
                        {(() => {
                          const DeviceIcon = getDeviceIcon(passkey.transports);
                          return (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-ink" aria-hidden="true">
                              <DeviceIcon className="h-5 w-5" />
                            </div>
                          );
                        })()}
                        <div className="flex-1">
                          <div className="font-medium text-slate-900">{passkey.deviceName || 'Dispozitiv fără nume'}</div>
                          <div className="text-sm text-slate-500">
                            Ultima folosire: {formatPasskeyDate(passkey.lastUsedAt)}
                          </div>
                          {passkey.backupEligible && (
                            <div className="text-xs text-indigo-600 mt-1">
                              <Cloud className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />{passkey.backupState ? 'Sincronizat' : 'Sincronizabil'}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleRenamePasskey(passkey.id, passkey.deviceName || 'Dispozitiv fără nume')}
                          className="grid size-12 place-items-center text-slate-600 hover:text-brand-ink transition"
                          title="Redenumește"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          onClick={() => handleDeletePasskey(passkey.id, passkey.deviceName || 'Dispozitiv fără nume')}
                          className="grid size-12 place-items-center text-slate-600 hover:text-red-600 transition"
                          title="Șterge"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Read-only Information */}
          <div className="mb-8 border-t pt-6">
            <h2 className="text-xl font-semibold text-slate-900 mb-4">Informații Personale</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">Data Nașterii</label>
                <p className="text-slate-900">{formatDate(profile.birthDate)}</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">Gen</label>
                <p className="text-slate-900">{profile.gender === 'M' ? 'Masculin' : profile.gender === 'F' ? 'Feminin' : '-'}</p>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">Stare Civilă</label>
                <p className="text-slate-900">{translateMaritalStatus(profile.maritalStatus)}</p>
              </div>
            </div>
          </div>

          {/* Family Information */}
          {profile.families && profile.families.length > 0 && (
            <div className="border-t pt-6">
              <h2 className="text-xl font-semibold text-slate-900 mb-4">
                {profile.families.length === 1 ? 'Familie' : 'Familii'}
              </h2>
              <div className="space-y-3">
                {profile.families.map((family: any) => (
                  <div key={family.family_id} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                    <span className="text-slate-900 font-medium">{family.family_name}</span>
                    <a
                      href={`/dashboard/families/${family.family_id}`}
                      className="text-brand-ink hover:text-brand-deep text-sm font-medium"
                    >
                      Vizualizare →
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          {profile.notes && (
            <div className="border-t pt-6 mt-6">
              <h2 className="text-xl font-semibold text-slate-900 mb-4">Note</h2>
              <p className="text-slate-700 bg-yellow-50 p-4 rounded-lg">{profile.notes}</p>
            </div>
          )}
        </div>
      </div>

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm && (
        <Dialog onDismiss={() => {
          setShowLogoutConfirm(false);
          setPasswordSuccess(true);
          setShowPasswordForm(false);
          setPasswordData({ oldPassword: '', newPassword: '', confirmPassword: '' });
        }}>
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">
              Parolă Schimbată cu Succes
            </h3>
            <p className="text-slate-700 mb-6">
              Parola dumneavoastră a fost schimbată cu succes. Ați fost deconectat de pe celelalte dispozitive. Doriți să vă deconectați și de aici, pentru a testa noua parolă, sau să rămâneți autentificat?
            </p>
            <div data-actions className="flex gap-3">
              <button
                data-dismiss
                className="flex-1 bg-surface border border-line-strong text-slate-800 py-2 px-4 rounded-xl hover:bg-slate-50 transition-colors min-h-12"
              >
                Rămâi Autentificat
              </button>
              <button
                onClick={handleLogout}
                className="flex-1 bg-brand text-white py-2 px-4 rounded-xl hover:bg-brand-deep transition-colors min-h-12"
              >
                Deconectare
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
