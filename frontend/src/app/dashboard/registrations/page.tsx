'use client';

import { FieldError } from '@/components/feedback/FieldError';
import { confirmAction, notify } from '@/components/feedback/feedback';
import ContactMenu from '@/components/ui/ContactMenu';
import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { formatRegistryNumber } from '@/lib/registryNumber';
import { registrationApi } from '@/lib/registrationApi';
import { RegistrationRequest } from '@/types';
import RegistrationDetails from '@/components/requests/RegistrationDetails';
import { useYearFilter } from '@/hooks/useYearFilter';
import YearPicker from '@/components/ui/YearPicker';

const submittedAt = (registration: RegistrationRequest) => registration.submitted_at;

export default function RegistrationsPage() {
  const params = useSearchParams();
  return <RegistrationsList key={params.toString()} initialAllYears={params.get('year') === 'all'} />;
}

function RegistrationsList({ initialAllYears }: { initialAllYears: boolean }) {
  const [validation, setValidation] = useState('');
  const [registrations, setRegistrations] = useState<RegistrationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const yearFilter = useYearFilter(registrations, submittedAt, initialAllYears);

  useEffect(() => {
    loadRegistrations();
  }, [filter]);

  const loadRegistrations = async () => {
    setLoading(true);
    try {
      const status = filter === 'all' ? undefined : filter;
      const response = await registrationApi.getAll(status);
      if (response.success && response.data) {
        setRegistrations(response.data);
      }
    } catch (error) {
      console.error('Failed to load registrations:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id: number) => {
    if (!await confirmAction('Aprobi înregistrarea?', '', 'Aprobă înregistrarea')) return;

    try {
      await registrationApi.approve(id);
      loadRegistrations();
      notify.success('Înregistrare aprobată cu succes!');
    } catch (error) {
      notify.error('Eroare la aprobare');
    }
  };

  const handleReject = async (id: number) => {
    if (!rejectReason.trim()) {
      setValidation('Introduceți un motiv pentru respingere');
      return;
    }

    try {
      await registrationApi.reject(id, rejectReason);
      setSelectedId(null);
      setValidation(''); setRejectReason('');
      loadRegistrations();
      notify.success('Înregistrare respinsă');
    } catch (error) {
      notify.error('Eroare la respingere');
    }
  };

  const handleDownload = async (id: number) => {
    setDownloadingId(id);
    try {
      await registrationApi.downloadPdf(id);
    } catch (error) {
      notify.error('Nu am putut descărca cererea. Încercați din nou.');
    } finally {
      setDownloadingId(null);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ro-RO');
  };

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Cereri de Înregistrare</h1>

      <div className="mb-4">
        <YearPicker
          allowAll
          years={yearFilter.years}
          currentYear={yearFilter.currentYear}
          selectedYear={yearFilter.selectedYear}
          onSelect={yearFilter.setSelectedYear}
        />
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <button
          onClick={() => setFilter('all')}
          aria-pressed={filter === 'all'}
          className={`px-4 py-2 rounded-xl ${
            filter === 'all' ? 'bg-brand text-white border border-brand' : 'bg-surface text-slate-700 border border-line-strong hover:bg-slate-50'
          } min-h-12`}
        >
          Toate
        </button>
        <button
          onClick={() => setFilter('pending')}
          aria-pressed={filter === 'pending'}
          className={`px-4 py-2 rounded-xl ${
            filter === 'pending' ? 'bg-brand text-white border border-brand' : 'bg-surface text-slate-700 border border-line-strong hover:bg-slate-50'
          } min-h-12`}
        >
          În Așteptare
        </button>
        <button
          onClick={() => setFilter('approved')}
          aria-pressed={filter === 'approved'}
          className={`px-4 py-2 rounded-xl ${
            filter === 'approved' ? 'bg-brand text-white border border-brand' : 'bg-surface text-slate-700 border border-line-strong hover:bg-slate-50'
          } min-h-12`}
        >
          Aprobate
        </button>
        <button
          onClick={() => setFilter('rejected')}
          aria-pressed={filter === 'rejected'}
          className={`px-4 py-2 rounded-xl ${
            filter === 'rejected' ? 'bg-brand text-white border border-brand' : 'bg-surface text-slate-700 border border-line-strong hover:bg-slate-50'
          } min-h-12`}
        >
          Respinse
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-line">
        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
          </div>
        ) : yearFilter.visibleItems.length === 0 ? (
          <p className="text-center text-slate-600 py-8">Nu există cereri</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {yearFilter.visibleItems.map((registration) => (
              <div key={registration.id} className="p-6">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold text-slate-900">
                      {registration.first_name} {registration.last_name}
                    </h3>
                    <div className="mt-2 grid grid-cols-1 gap-4 text-sm text-slate-600 sm:grid-cols-2">
                      <div>
                        <span className="font-medium">Data nașterii:</span> {formatDate(registration.birth_date)}
                      </div>
                      <div>
                        <span className="font-medium">Gen:</span> {registration.gender === 'M' ? 'Masculin' : 'Feminin'}
                      </div>
                      {registration.email && (
                        <div className="min-w-0">
                          <span className="font-medium">Email:</span>
                          <ContactMenu kind="email" value={registration.email} />
                        </div>
                      )}
                      {registration.phone_number && (
                        <div className="min-w-0">
                          <span className="font-medium">Telefon:</span>
                          <ContactMenu kind="phone" value={registration.phone_number} />
                        </div>
                      )}
                      <div>
                        <span className="font-medium">Trimis la:</span> {formatDate(registration.submitted_at)}
                      </div>
                      {registration.registry_number && (
                        <div>
                          <span className="font-medium">Înregistrată:</span> {formatRegistryNumber(registration.registry_number, registration.registry_date)}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => setExpandedId(expandedId === registration.id ? null : registration.id)}
                      aria-expanded={expandedId === registration.id}
                      className="mt-3 min-h-11 text-sm font-semibold text-brand-ink underline underline-offset-4 hover:text-brand-deep"
                    >
                      {expandedId === registration.id ? 'Ascunde detaliile' : 'Vezi toate detaliile cererii'}
                    </button>
                    {expandedId === registration.id && <RegistrationDetails registration={registration} />}
                  </div>

                  <div className="ml-4 flex flex-col gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium ${
                        registration.status === 'pending'
                          ? 'bg-yellow-100 text-yellow-800'
                          : registration.status === 'approved'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {registration.status === 'pending'
                        ? 'În așteptare'
                        : registration.status === 'approved'
                        ? 'Aprobat'
                        : 'Respins'}
                    </span>

                    <button
                      onClick={() => handleDownload(registration.id)}
                      disabled={downloadingId === registration.id}
                      className="bg-surface border border-line-strong text-slate-800 px-4 py-1 rounded-xl text-sm hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                    >
                      {downloadingId === registration.id ? 'Se descarcă…' : 'Descarcă cererea (PDF)'}
                    </button>

                    {registration.status === 'pending' && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleApprove(registration.id)}
                          className="bg-brand text-white px-4 py-1 rounded-xl text-sm hover:bg-brand-deep"
                        >
                          Aprobă
                        </button>
                        <button
                          onClick={() => setSelectedId(registration.id)}
                          className="bg-surface border border-red-200 text-red-700 px-4 py-1 rounded-xl text-sm hover:bg-red-50"
                        >
                          Respinge
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {selectedId === registration.id && (
                  <div className="mt-4 p-4 bg-slate-50 rounded-lg">
                    <label htmlFor="registrations-rejectReason" className="block text-sm font-semibold text-slate-800 mb-2">
                      Motiv respingere
                    </label>
                    <textarea id="registrations-rejectReason"
                      value={rejectReason} aria-invalid={!!validation} aria-describedby="reason-error"
                      onChange={(e) => { setValidation(''); setRejectReason(e.target.value); }}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                      rows={3}
                      placeholder="Introduceți motivul respingerii..."
                    />
                    <FieldError id="reason-error" message={validation} />
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() => handleReject(registration.id)}
                        className="bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 min-h-12"
                      >
                        Confirmă Respingere
                      </button>
                      <button
                        onClick={() => {
                          setSelectedId(null);
                          setValidation(''); setRejectReason('');
                        }}
                        className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
                      >
                        Anulează
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
