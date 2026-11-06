'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { memberApi } from '@/lib/memberApi';
import { ministryRolesApi, MinistryRole, MemberMinistryRole } from '@/lib/api/ministryRoles';
import { Member } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { isValidE164, normalizeRomanianPhone, getPhoneValidationError } from '@/lib/phoneValidator';

export default function EditMemberPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<Member>>({});
  const [ministryRoles, setMinistryRoles] = useState<MinistryRole[]>([]);
  const [selectedMinistryRoleIds, setSelectedMinistryRoleIds] = useState<Set<number>>(new Set());

  // Account roles are managed in "Utilizatori și acces", which only admins see.
  const isAdmin = user?.roles.includes('admin') ?? false;

  useEffect(() => {
    loadMember();
    loadMinistryRoles();
  }, []);

  const loadMember = async () => {
    try {
      const response = await memberApi.getById(Number(params.id));
      if (response.success && response.data) {
        setFormData(response.data);
        // Load member's ministry roles after we know gender
        if (response.data.gender === 'M') {
          loadMemberMinistryRoles();
        }
      }
    } catch (error) {
      console.error('Failed to load member:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadMinistryRoles = async () => {
    try {
      const response = await ministryRolesApi.getAll();
      if (response.success && response.data) {
        setMinistryRoles(response.data);
      }
    } catch (error) {
      console.error('Failed to load ministry roles:', error);
    }
  };

  const loadMemberMinistryRoles = async () => {
    try {
      const response = await ministryRolesApi.getMemberRoles(Number(params.id));
      if (response.success && response.data) {
        setSelectedMinistryRoleIds(new Set(response.data.map((r: any) => r.role_id ?? r.id)));
      }
    } catch (error) {
      console.error('Failed to load member ministry roles:', error);
    }
  };

  const handleMinistryRoleToggle = (roleId: number) => {
    setSelectedMinistryRoleIds((prev) => {
      const next = new Set(prev);
      if (next.has(roleId)) {
        next.delete(roleId);
      } else {
        next.add(roleId);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate and normalize phone number
    if (formData.phone_number) {
      if (!isValidE164(formData.phone_number)) {
        const normalized = normalizeRomanianPhone(formData.phone_number);
        if (normalized) {
          // Auto-correct the phone number
          setFormData(prev => ({ ...prev, phone_number: normalized }));
          setPhoneError(null);
        } else {
          setPhoneError('Format invalid. Folosiți formatul: +40XXXXXXXXX');
          return;
        }
      }
    }

    setSaving(true);

    try {
      await memberApi.update(Number(params.id), formData);

      // Save ministry roles for male members
      if (formData.gender === 'M') {
        await ministryRolesApi.setMemberRoles(
          Number(params.id),
          Array.from(selectedMinistryRoleIds)
        );
      }

      router.push(`/dashboard/members/${params.id}`);
    } catch (error) {
      alert('Eroare la actualizarea membrului');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;

    // Clear phone error when user types
    if (name === 'phone_number') {
      setPhoneError(null);
    }

    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
    }));
  };

  // Validate phone on blur
  const handlePhoneBlur = () => {
    if (formData.phone_number) {
      const error = getPhoneValidationError(formData.phone_number);
      setPhoneError(error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Editare Membru</h1>

      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Personal Information */}
          <div>
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Informații Personale</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="edit-first-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Prenume *
                </label>
                <input id="edit-first-name"
                  type="text"
                  name="first_name"
                  value={formData.first_name || ''}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-last-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Nume *
                </label>
                <input id="edit-last-name"
                  type="text"
                  name="last_name"
                  value={formData.last_name || ''}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-birth-date" className="block text-sm font-semibold text-slate-800 mb-2">
                  Data Nașterii *
                </label>
                <input id="edit-birth-date"
                  type="date"
                  name="birth_date"
                  value={formData.birth_date ? new Date(formData.birth_date).toISOString().split('T')[0] : ''}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-gender" className="block text-sm font-semibold text-slate-800 mb-2">
                  Gen *
                </label>
                <select id="edit-gender"
                  name="gender"
                  value={formData.gender || 'M'}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="M">Masculin</option>
                  <option value="F">Feminin</option>
                </select>
              </div>

              <div>
                <label htmlFor="edit-marital-status" className="block text-sm font-semibold text-slate-800 mb-2">
                  Stare Civilă
                </label>
                <select id="edit-marital-status"
                  name="marital_status"
                  value={formData.marital_status || 'S'}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="S">Necăsătorit/ă</option>
                  <option value="M">Căsătorit/ă</option>
                  <option value="W">Văduv/ă</option>
                  <option value="D">Divorțat/ă</option>
                </select>
              </div>
            </div>
          </div>

          {/* Contact Information */}
          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Contact</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="edit-email" className="block text-sm font-semibold text-slate-800 mb-2">
                  Email
                </label>
                <input id="edit-email"
                  type="text"
                  name="email"
                  value={formData.email || ''}
                  onChange={handleChange}
                  placeholder="exemplu@email.com"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
                <p className="text-xs text-slate-500 mt-1">Opțional - lasă necompletat dacă nu există</p>
              </div>

              <div>
                <label htmlFor="edit-phone-number" className="block text-sm font-semibold text-slate-800 mb-2">
                  Telefon
                </label>
                <input id="edit-phone-number"
                  type="tel"
                  name="phone_number"
                  value={formData.phone_number || ''}
                  onChange={handleChange}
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
              </div>
            </div>
          </div>

          {/* Address */}
          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Adresă</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="edit-address-city" className="block text-sm font-semibold text-slate-800 mb-2">
                  Oraș
                </label>
                <input id="edit-address-city"
                  type="text"
                  name="address_city"
                  value={formData.address_city || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-address-street" className="block text-sm font-semibold text-slate-800 mb-2">
                  Stradă
                </label>
                <input id="edit-address-street"
                  type="text"
                  name="address_street"
                  value={formData.address_street || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-address-street-no" className="block text-sm font-semibold text-slate-800 mb-2">
                  Număr
                </label>
                <input id="edit-address-street-no"
                  type="text"
                  name="address_street_no"
                  value={formData.address_street_no || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-address-block-no" className="block text-sm font-semibold text-slate-800 mb-2">
                  Bloc
                </label>
                <input id="edit-address-block-no"
                  type="text"
                  name="address_block_no"
                  value={formData.address_block_no || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-address-stairway" className="block text-sm font-semibold text-slate-800 mb-2">
                  Scară
                </label>
                <input id="edit-address-stairway"
                  type="text"
                  name="address_stairway"
                  value={formData.address_stairway || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-address-floor" className="block text-sm font-semibold text-slate-800 mb-2">
                  Etaj
                </label>
                <input id="edit-address-floor"
                  type="number"
                  name="address_floor"
                  value={formData.address_floor || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-address-appartment-no" className="block text-sm font-semibold text-slate-800 mb-2">
                  Apartament
                </label>
                <input id="edit-address-appartment-no"
                  type="number"
                  name="address_appartment_no"
                  value={formData.address_appartment_no || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Church Information */}
          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Informații Biserică</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="edit-baptism-date" className="block text-sm font-semibold text-slate-800 mb-2">
                  Data Botezului
                </label>
                <input id="edit-baptism-date"
                  type="text"
                  name="baptism_date"
                  value={formData.baptism_date || ''}
                  onChange={handleChange}
                  placeholder="Ex: 15.06.2020 sau vara 2020"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
                <p className="text-xs text-slate-500 mt-1">Format liber (ex: "15.06.2020" sau "vara 2020")</p>
              </div>

              <div>
                <label htmlFor="edit-baptism-church" className="block text-sm font-semibold text-slate-800 mb-2">
                  Biserica Botezului
                </label>
                <input id="edit-baptism-church"
                  type="text"
                  name="baptism_church"
                  value={formData.baptism_church || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-baptised-by" className="block text-sm font-semibold text-slate-800 mb-2">
                  Botezat De
                </label>
                <input id="edit-baptised-by"
                  type="text"
                  name="baptised_by"
                  value={formData.baptised_by || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-member-since" className="block text-sm font-semibold text-slate-800 mb-2">
                  Membru din Data de
                </label>
                <input id="edit-member-since"
                  type="date"
                  name="member_since"
                  value={formData.member_since ? new Date(formData.member_since).toISOString().split('T')[0] : ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-member-method" className="block text-sm font-semibold text-slate-800 mb-2">
                  Metoda Intrare
                </label>
                <select id="edit-member-method"
                  name="member_method"
                  value={formData.member_method || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="">Selectează...</option>
                  <option value="B">Botez</option>
                  <option value="T">Transfer</option>
                </select>
              </div>

              <div className="flex items-center">
                <input
                  type="checkbox"
                  name="is_registered_member"
                  checked={formData.is_registered_member || false}
                  onChange={handleChange}
                  className="w-4 h-4 text-brand-ink rounded focus:ring-focus"
                />
                <label className="ml-2 text-sm text-slate-700">
                  Membru înregistrat
                </label>
              </div>
            </div>
          </div>

          {/* Spouse Information */}
          {formData.marital_status === 'M' && (
            <div className="border-t pt-6">
              <h3 className="text-lg font-semibold text-slate-900 mb-4">Informații Soț/Soție</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="edit-spouse-name" className="block text-sm font-semibold text-slate-800 mb-2">
                    Nume Soț/Soție
                  </label>
                  <input id="edit-spouse-name"
                    type="text"
                    name="spouse_name"
                    value={formData.spouse_name || ''}
                    onChange={handleChange}
                    placeholder="Pentru soți care nu sunt membri"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="edit-spouse-religion" className="block text-sm font-semibold text-slate-800 mb-2">
                    Religia Soț/Soție
                  </label>
                  <input id="edit-spouse-religion"
                    type="text"
                    name="spouse_religion"
                    value={formData.spouse_religion || ''}
                    onChange={handleChange}
                    placeholder="Pentru soți care nu sunt membri"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Note</h3>
            <div>
              <label htmlFor="edit-notes" className="block text-sm font-semibold text-slate-800 mb-2">
                Notițe Suplimentare
              </label>
              <textarea id="edit-notes"
                name="notes"
                value={formData.notes || ''}
                onChange={handleChange}
                rows={4}
                placeholder="Informații suplimentare despre membru..."
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
            </div>
          </div>

          {/* Ministry Roles - only for male members */}
          {formData.gender === 'M' && ministryRoles.length > 0 && (
            <div className="border-t pt-6">
              <h3 className="text-lg font-semibold text-slate-900 mb-4">Roluri Slujire</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {ministryRoles.map((role) => (
                  <label key={role.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedMinistryRoleIds.has(role.id)}
                      onChange={() => handleMinistryRoleToggle(role.id)}
                      className="w-4 h-4 text-brand-ink rounded focus:ring-focus"
                    />
                    <span className="text-sm text-slate-700">{role.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Account & Access Section */}
          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold mb-4">Cont & Acces</h3>

            {/* Account Status */}
            <div className="mb-4">
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                Status Cont
              </label>
              <div className="flex items-center gap-2">
                {formData.user_id ? (
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800">
                    ✓ Cont revendicat
                  </span>
                ) : (
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-slate-100 text-slate-800">
                    Fără cont
                  </span>
                )}
              </div>
            </div>

            {formData.user_id && isAdmin && (
              <div>
                <p className="block text-sm font-semibold text-slate-800 mb-2">Rolurile contului</p>
                <Link href={`/dashboard/users?user=${formData.user_id}`} className="font-semibold text-brand hover:underline">
                  Vezi și schimbă rolurile în Utilizatori și acces →
                </Link>
              </div>
            )}
          </div>

          <div className="flex gap-4">
            <button
              type="submit"
              disabled={saving}
              className="bg-brand text-white px-6 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 min-h-12"
            >
              {saving ? 'Se salvează...' : 'Salvează'}
            </button>
            <button
              type="button"
              onClick={() => router.back()}
              className="bg-surface border border-line-strong text-slate-800 px-6 py-2 rounded-xl hover:bg-slate-50 min-h-12"
            >
              Anulează
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
