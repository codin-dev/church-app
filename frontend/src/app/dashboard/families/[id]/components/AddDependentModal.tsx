'use client';

import { FieldError } from '@/components/feedback/FieldError';
import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import { MapPin } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  familyId: number;
  onSuccess: () => void;
}

export default function AddDependentModal({ isOpen, onClose, familyId, onSuccess }: Props) {
  const [validation, setValidation] = useState('');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    birth_date: '',
    gender: '' as 'M' | 'F' | '',
  });

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.gender) {
      setValidation('Vă rugăm să selectați genul');
      return;
    }

    setLoading(true);
    try {
      const { familyApi } = await import('@/lib/familyApi');
      await familyApi.addDependent(familyId, {
        first_name: formData.first_name,
        last_name: formData.last_name,
        birth_date: formData.birth_date,
        gender: formData.gender as 'M' | 'F',
      });

      notify.success('Aparținător adăugat cu succes!');
      setFormData({ first_name: '', last_name: '', birth_date: '', gender: '' });
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Failed to add dependent:', error);
      notify.error('Eroare la adăugarea aparținătorului');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setValidation('');
    setFormData({ first_name: '', last_name: '', birth_date: '', gender: '' });
    onClose();
  };

  // Get today's date in YYYY-MM-DD format for max date
  const today = new Date().toISOString().split('T')[0];

  return (
    <Dialog onDismiss={handleClose} protectChanges busy={loading}>
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full mx-4">
        <div className="flex items-center justify-between p-6 border-b border-slate-200">
          <h2 className="text-xl font-bold text-slate-900">Adaugă un aparținător</h2>
          <button
            data-dismiss aria-label="Închide"
            className="text-slate-400 hover:text-slate-600"
            disabled={loading}
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          <div className="space-y-4">
            {/* First Name */}
            <div>
              <label htmlFor="components-first-name" className="block text-sm font-semibold text-slate-800 mb-1">
                Prenume <span className="text-red-500">*</span>
              </label>
              <input id="components-first-name"
                type="text"
                value={formData.first_name}
                onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                required
                maxLength={100}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                placeholder="ex: Ion"
              />
            </div>

            {/* Last Name */}
            <div>
              <label htmlFor="components-last-name" className="block text-sm font-semibold text-slate-800 mb-1">
                Nume <span className="text-red-500">*</span>
              </label>
              <input id="components-last-name"
                type="text"
                value={formData.last_name}
                onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                required
                maxLength={100}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                placeholder="ex: Popescu"
              />
            </div>

            {/* Birth Date */}
            <div>
              <label htmlFor="components-birth-date" className="block text-sm font-semibold text-slate-800 mb-1">
                Data Nașterii <span className="text-red-500">*</span>
              </label>
              <input id="components-birth-date"
                type="date"
                value={formData.birth_date}
                onChange={(e) => setFormData({ ...formData, birth_date: e.target.value })}
                required
                max={today}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
            </div>

            {/* Gender */}
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                Gen <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-4" onChange={() => setValidation('')}>
                <label className="flex items-center">
                  <input
                    type="radio"
                    name="gender"
                    value="M"
                    checked={formData.gender === 'M'}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value as 'M' })}
                    className="mr-2"
                  />
                  Masculin
                </label>
                <label className="flex items-center">
                  <input
                    type="radio"
                    name="gender"
                    value="F"
                    checked={formData.gender === 'F'}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value as 'F' })}
                    className="mr-2"
                  />
                  Feminin
                </label>
              </div>
              <FieldError message={validation} />
            </div>

            {/* Info Box */}
            <div className="bg-brand-50 border border-brand-200 rounded-lg p-3">
              <p className="text-sm text-brand-ink">
                <strong><MapPin className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Info:</strong> Adresa va fi moștenită automat de la părinți
                (tată cu prioritate, apoi mamă).
              </p>
            </div>
          </div>

          {/* Buttons */}
          <div data-actions className="flex gap-3 mt-6">
            <button
              type="button"
              data-dismiss
              disabled={loading}
              className="flex-1 px-4 py-2 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-h-12"
            >
              Anulează
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:bg-brand-300 min-h-12"
            >
              {loading ? 'Se adaugă...' : 'Adaugă Aparținător'}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
