'use client';

import { FieldError } from '@/components/feedback/FieldError';
import { confirmAction, notify } from '@/components/feedback/feedback';
import ContactMenu from '@/components/ui/ContactMenu';
import { useState, useEffect } from 'react';
import { formatRegistryNumber } from '@/lib/registryNumber';
import { baptismRequestApi } from '@/lib/baptismRequestApi';
import { BaptismRequest } from '@/types';
import { FileText } from 'lucide-react';
import { useYearFilter } from '@/hooks/useYearFilter';
import YearPicker from '@/components/ui/YearPicker';

const createdAt = (request: BaptismRequest) => request.created_at;

export default function BaptismRequestsPage() {
  const [validation, setValidation] = useState('');
  const [requests, setRequests] = useState<BaptismRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'completed'>('pending');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const yearFilter = useYearFilter(requests, createdAt);

  useEffect(() => {
    loadRequests();
  }, [filter]);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const status = filter === 'all' ? undefined : filter;
      const response = await baptismRequestApi.getAll(status);
      if (response.success && response.data) {
        setRequests(response.data);
      }
    } catch (error) {
      console.error('Failed to load baptism requests:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id: number) => {
    if (!await confirmAction('Aprobi cererea de botez?', 'La aprobare se generează un document PDF.', 'Aprobă')) return;

    try {
      await baptismRequestApi.approve(id);
      loadRequests();
      notify.success('Cerere aprobată cu succes! PDF-ul a fost generat.');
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
      await baptismRequestApi.reject(id, rejectReason);
      setSelectedId(null);
      setValidation(''); setRejectReason('');
      loadRequests();
      notify.success('Cerere respinsă');
    } catch (error) {
      notify.error('Eroare la respingere');
    }
  };

  const handleComplete = async (id: number) => {
    if (!await confirmAction('Botezul a avut loc?', 'Cererea va fi marcată ca finalizată.', 'Confirmă botezul')) return;

    try {
      await baptismRequestApi.complete(id);
      loadRequests();
      notify.success('Cerere marcată ca finalizată');
    } catch (error) {
      notify.error('Eroare la finalizare');
    }
  };

  const handleDelete = async (id: number) => {
    if (!await confirmAction('Ștergi cererea de botez?', 'După ștergere, nu o mai poți recupera.', 'Șterge cererea', true)) return;

    try {
      await baptismRequestApi.delete(id);
      loadRequests();
      notify.success('Cerere ștearsă cu succes');
    } catch (error) {
      notify.error('Eroare la ștergere');
    }
  };

  const handleDownloadPdf = async (id: number) => {
    try {
      await baptismRequestApi.downloadPdf(id);
    } catch (error) {
      notify.error('Eroare la descărcarea PDF-ului');
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('ro-RO');
  };

  const toggleExpanded = (id: number) => {
    setExpandedId(expandedId === id ? null : id);
  };

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Cereri de Botez</h1>

      <div className="mb-4">
        <YearPicker
          years={yearFilter.years}
          currentYear={yearFilter.currentYear}
          selectedYear={yearFilter.selectedYear}
          onSelect={yearFilter.setSelectedYear}
        />
      </div>

      <div className="mb-6 flex gap-2 flex-wrap">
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
        <button
          onClick={() => setFilter('completed')}
          aria-pressed={filter === 'completed'}
          className={`px-4 py-2 rounded-xl ${
            filter === 'completed' ? 'bg-brand text-white border border-brand' : 'bg-surface text-slate-700 border border-line-strong hover:bg-slate-50'
          } min-h-12`}
        >
          Finalizate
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
            {yearFilter.visibleItems.map((request) => (
              <div key={request.id} className="p-6">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold text-slate-900">
                        {request.first_name} {request.last_name}
                      </h3>
                      <button
                        onClick={() => toggleExpanded(request.id)}
                        className="text-brand-ink hover:text-brand-deep text-sm"
                      >
                        {expandedId === request.id ? '▼ Mai puțin' : '▶ Mai mult'}
                      </button>
                    </div>

                    <div className="mt-2 grid grid-cols-1 gap-4 text-sm text-slate-600 sm:grid-cols-2">
                      <div>
                        <span className="font-medium">Data nașterii:</span> {formatDate(request.birth_date)}
                      </div>
                      <div className="min-w-0">
                        <span className="font-medium">Telefon:</span>
                        <ContactMenu kind="phone" value={request.phone} />
                      </div>
                      {request.email && (
                        <div className="min-w-0">
                          <span className="font-medium">Email:</span>
                          <ContactMenu kind="email" value={request.email} />
                        </div>
                      )}
                      <div>
                        <span className="font-medium">Data dorită botez:</span> {formatDate(request.baptism_date)}
                      </div>
                      <div>
                        <span className="font-medium">Cerere trimisă:</span> {formatDate(request.created_at)}
                      </div>
                      {request.registry_number && (
                        <div>
                          <span className="font-medium">Înregistrată:</span> {formatRegistryNumber(request.registry_number, request.registry_date)}
                        </div>
                      )}
                    </div>

                    {/* Expanded details */}
                    {expandedId === request.id && (
                      <div className="mt-4 p-4 bg-slate-50 rounded-lg">
                        <div className="grid grid-cols-2 gap-4 text-sm">
                          <div>
                            <span className="font-medium text-slate-700">Locul nașterii:</span>
                            <p className="text-slate-900">{request.birth_place}, {request.birth_county}</p>
                          </div>
                          <div>
                            <span className="font-medium text-slate-700">Domiciliu:</span>
                            <p className="text-slate-900">{request.residence_city}</p>
                            <p className="text-slate-600 text-xs">{request.residence_address}</p>
                          </div>
                          {request.notes && (
                            <div className="col-span-2">
                              <span className="font-medium text-slate-700">Observații:</span>
                              <p className="text-slate-900 mt-1">{request.notes}</p>
                            </div>
                          )}
                          {request.rejection_reason && (
                            <div className="col-span-2">
                              <span className="font-medium text-red-700">Motiv respingere:</span>
                              <p className="text-red-900 mt-1">{request.rejection_reason}</p>
                            </div>
                          )}
                          {request.approved_at && (
                            <div>
                              <span className="font-medium text-slate-700">Aprobat la:</span>
                              <p className="text-slate-900">{formatDate(request.approved_at)}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="ml-4 flex flex-col gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium ${
                        request.status === 'pending'
                          ? 'bg-yellow-100 text-yellow-800'
                          : request.status === 'approved'
                          ? 'bg-green-100 text-green-800'
                          : request.status === 'rejected'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-purple-100 text-purple-800'
                      }`}
                    >
                      {request.status === 'pending'
                        ? 'În așteptare'
                        : request.status === 'approved'
                        ? 'Aprobat'
                        : request.status === 'rejected'
                        ? 'Respins'
                        : 'Finalizat'}
                    </span>

                    {request.status === 'pending' && (
                      <div className="flex flex-col gap-2">
                        <button
                          onClick={() => handleApprove(request.id)}
                          className="bg-brand text-white px-4 py-1 rounded-xl text-sm hover:bg-brand-deep whitespace-nowrap"
                        >
                          Aprobă
                        </button>
                        <button
                          onClick={() => setSelectedId(request.id)}
                          className="bg-surface border border-red-200 text-red-700 px-4 py-1 rounded-xl text-sm hover:bg-red-50"
                        >
                          Respinge
                        </button>
                      </div>
                    )}

                    {request.status === 'approved' && (
                      <>
                        {request.pdf_path && (
                          <button
                            onClick={() => handleDownloadPdf(request.id)}
                            className="bg-brand text-white px-4 py-1 rounded-xl text-sm hover:bg-brand-deep whitespace-nowrap"
                          >
                            <FileText className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Descarcă PDF
                          </button>
                        )}
                        <button
                          onClick={() => handleComplete(request.id)}
                          className="bg-brand text-white px-4 py-1 rounded-xl text-sm hover:bg-brand-deep whitespace-nowrap"
                        >
                          Marchează Finalizat
                        </button>
                      </>
                    )}

                    {(request.status === 'rejected' || request.status === 'completed') && (
                      <>
                        {request.pdf_path && (
                          <button
                            onClick={() => handleDownloadPdf(request.id)}
                            className="bg-brand text-white px-4 py-1 rounded-xl text-sm hover:bg-brand-deep whitespace-nowrap"
                          >
                            <FileText className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Descarcă PDF
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(request.id)}
                          className="bg-surface border border-line-strong text-slate-800 px-4 py-1 rounded-xl text-sm hover:bg-slate-50"
                        >
                          Șterge
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {selectedId === request.id && (
                  <div className="mt-4 p-4 bg-slate-50 rounded-lg">
                    <label htmlFor="requests-rejectReason" className="block text-sm font-semibold text-slate-800 mb-2">
                      Motiv respingere
                    </label>
                    <textarea id="requests-rejectReason"
                      value={rejectReason} aria-invalid={!!validation} aria-describedby="reason-error"
                      onChange={(e) => { setValidation(''); setRejectReason(e.target.value); }}
                      className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                      rows={3}
                      placeholder="Introduceți motivul respingerii..."
                    />
                    <FieldError id="reason-error" message={validation} />
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() => handleReject(request.id)}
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
