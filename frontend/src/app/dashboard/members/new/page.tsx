'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { memberApi } from '@/lib/memberApi';
import { isValidE164, normalizeRomanianPhone, getPhoneValidationError } from '@/lib/phoneValidator';

export default function NewMemberPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    birth_date: '',
    gender: 'M' as 'M' | 'F',
    marital_status: 'S' as 'S' | 'M' | 'W' | 'D',
    email: '',
    phone_number: '',
    address_city: '',
    address_street: '',
    address_street_no: '',
    address_block_no: '',
    address_stairway: '',
    address_floor: '',
    address_appartment_no: '',
    spouse_name: '',
    spouse_religion: '',
    is_registered_member: true,
    member_since: '',
    member_method: 'B' as 'B' | 'T',
    baptism_date: '',
    baptism_church: '',
    baptised_by: '',
  });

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

    setLoading(true);

    try {
      // Prepare data - convert empty strings to undefined and parse numbers
      const submitData = {
        ...formData,
        phone_number: formData.phone_number || undefined,
        address_floor: formData.address_floor ? parseInt(formData.address_floor) : undefined,
        address_appartment_no: formData.address_appartment_no ? parseInt(formData.address_appartment_no) : undefined,
        // Only include spouse details if married
        spouse_name: formData.marital_status === 'M' ? formData.spouse_name : undefined,
        spouse_religion: formData.marital_status === 'M' ? formData.spouse_religion : undefined,
        // Only include membership details if registered member
        member_since: formData.is_registered_member && formData.member_since ? formData.member_since : undefined,
        member_method: formData.is_registered_member && formData.member_since ? formData.member_method : undefined,
      };

      await memberApi.create(submitData);
      router.push('/dashboard/members');
    } catch (error) {
      alert('Eroare la crearea membrului');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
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

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Adaugă Membru Nou</h1>

      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Personal Information */}
          <div>
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Informații Personale</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="new-first-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Prenume *
                </label>
                <input id="new-first-name"
                  type="text"
                  name="first_name"
                  value={formData.first_name}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-last-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Nume *
                </label>
                <input id="new-last-name"
                  type="text"
                  name="last_name"
                  value={formData.last_name}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-birth-date" className="block text-sm font-semibold text-slate-800 mb-2">
                  Data Nașterii *
                </label>
                <input id="new-birth-date"
                  type="date"
                  name="birth_date"
                  value={formData.birth_date}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-gender" className="block text-sm font-semibold text-slate-800 mb-2">
                  Gen *
                </label>
                <select id="new-gender"
                  name="gender"
                  value={formData.gender}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="M">Masculin</option>
                  <option value="F">Feminin</option>
                </select>
              </div>

              <div>
                <label htmlFor="new-marital-status" className="block text-sm font-semibold text-slate-800 mb-2">
                  Stare Civilă
                </label>
                <select id="new-marital-status"
                  name="marital_status"
                  value={formData.marital_status}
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
                <label htmlFor="new-email" className="block text-sm font-semibold text-slate-800 mb-2">
                  Email
                </label>
                <input id="new-email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="exemplu@email.com"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
                <p className="text-xs text-slate-500 mt-1">Opțional - lasă necompletat dacă nu există</p>
              </div>

              <div>
                <label htmlFor="new-phone-number" className="block text-sm font-semibold text-slate-800 mb-2">
                  Telefon
                </label>
                <input id="new-phone-number"
                  type="tel"
                  name="phone_number"
                  value={formData.phone_number}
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
                <label htmlFor="new-address-city" className="block text-sm font-semibold text-slate-800 mb-2">
                  Oraș
                </label>
                <input id="new-address-city"
                  type="text"
                  name="address_city"
                  value={formData.address_city}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-address-street" className="block text-sm font-semibold text-slate-800 mb-2">
                  Stradă
                </label>
                <input id="new-address-street"
                  type="text"
                  name="address_street"
                  value={formData.address_street}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-address-street-no" className="block text-sm font-semibold text-slate-800 mb-2">
                  Număr
                </label>
                <input id="new-address-street-no"
                  type="text"
                  name="address_street_no"
                  value={formData.address_street_no}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-address-block-no" className="block text-sm font-semibold text-slate-800 mb-2">
                  Bloc
                </label>
                <input id="new-address-block-no"
                  type="text"
                  name="address_block_no"
                  value={formData.address_block_no}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-address-stairway" className="block text-sm font-semibold text-slate-800 mb-2">
                  Scară
                </label>
                <input id="new-address-stairway"
                  type="text"
                  name="address_stairway"
                  value={formData.address_stairway}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-address-floor" className="block text-sm font-semibold text-slate-800 mb-2">
                  Etaj
                </label>
                <input id="new-address-floor"
                  type="number"
                  name="address_floor"
                  value={formData.address_floor}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-address-appartment-no" className="block text-sm font-semibold text-slate-800 mb-2">
                  Apartament
                </label>
                <input id="new-address-appartment-no"
                  type="number"
                  name="address_appartment_no"
                  value={formData.address_appartment_no}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Spouse Information */}
          {formData.marital_status === 'M' && (
            <div className="border-t pt-6">
              <h3 className="text-lg font-semibold text-slate-900 mb-4">Informații Soț/Soție</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="new-spouse-name" className="block text-sm font-semibold text-slate-800 mb-2">
                    Nume Soț/Soție
                  </label>
                  <input id="new-spouse-name"
                    type="text"
                    name="spouse_name"
                    value={formData.spouse_name}
                    onChange={handleChange}
                    placeholder="Pentru soți care nu sunt membri"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="new-spouse-religion" className="block text-sm font-semibold text-slate-800 mb-2">
                    Religia Soț/Soție
                  </label>
                  <input id="new-spouse-religion"
                    type="text"
                    name="spouse_religion"
                    value={formData.spouse_religion}
                    onChange={handleChange}
                    placeholder="Pentru soți care nu sunt membri"
                    className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Church Information */}
          <div className="border-t pt-6">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Informații Biserică</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="new-baptism-date" className="block text-sm font-semibold text-slate-800 mb-2">
                  Data Botezului
                </label>
                <input id="new-baptism-date"
                  type="date"
                  name="baptism_date"
                  value={formData.baptism_date}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-baptism-church" className="block text-sm font-semibold text-slate-800 mb-2">
                  Biserica Botezului
                </label>
                <input id="new-baptism-church"
                  type="text"
                  name="baptism_church"
                  value={formData.baptism_church}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-baptised-by" className="block text-sm font-semibold text-slate-800 mb-2">
                  Botezat De
                </label>
                <input id="new-baptised-by"
                  type="text"
                  name="baptised_by"
                  value={formData.baptised_by}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              {/* Membership Fields - Show only if registered member */}
              {formData.is_registered_member && (
                <>
                  <div>
                    <label htmlFor="new-member-since" className="block text-sm font-semibold text-slate-800 mb-2">
                      Membru din Data de
                    </label>
                    <input id="new-member-since"
                      type="date"
                      name="member_since"
                      value={formData.member_since}
                      onChange={handleChange}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="new-member-method" className="block text-sm font-semibold text-slate-800 mb-2">
                      Metoda Intrare
                    </label>
                    <select id="new-member-method"
                      name="member_method"
                      value={formData.member_method}
                      onChange={handleChange}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                    >
                      <option value="B">Botez</option>
                      <option value="T">Transfer</option>
                    </select>
                  </div>
                </>
              )}

              <div className="flex items-center">
                <input
                  type="checkbox"
                  name="is_registered_member"
                  checked={formData.is_registered_member}
                  onChange={handleChange}
                  className="w-4 h-4 text-brand-ink rounded focus:ring-focus"
                />
                <label className="ml-2 text-sm text-slate-700">
                  Membru înregistrat
                </label>
              </div>
            </div>
          </div>

          <div className="flex gap-4">
            <button
              type="submit"
              disabled={loading}
              className="bg-brand text-white px-6 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 min-h-12"
            >
              {loading ? 'Se salvează...' : 'Salvează'}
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
