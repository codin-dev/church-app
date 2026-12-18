'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import { api } from '@/lib/api';
import { API_BASE } from '@/lib/apiBase';
import { useAuth } from '@/contexts/AuthContext';

export default function ReportsPage() {
  const [loading, setLoading] = useState(false);
  // The files with members' data need export_data; generate_reports alone shows only the statistics
  const { hasPermission } = useAuth();
  const canExport = hasPermission('export_data');
  const [reportType, setReportType] = useState<'members' | 'demographics' | 'birthday' | 'growth' | 'families' | 'familyStats'>(
    canExport ? 'members' : 'demographics'
  );
  const [filters, setFilters] = useState({
    format: 'excel',
    search: '',
    gender: '',
    isRegistered: '',
    maritalStatus: '',
    memberMethod: '',
    memberStatus: 'active',
    minAge: '',
    maxAge: '',
    month: new Date().getMonth() + 1,
    startDate: '',
    endDate: '',
  });
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [statsData, setStatsData] = useState<any>(null);

  const handleGenerateReport = async () => {
    setLoading(true);
    try {
      let endpoint = '';
      const params = new URLSearchParams();

      if (reportType === 'members') {
        endpoint = '/reports/members';
        params.append('format', filters.format);
        if (filters.search) params.append('search', filters.search);
        if (filters.gender) params.append('gender', filters.gender);
        if (filters.isRegistered) params.append('isRegistered', filters.isRegistered);
        if (filters.maritalStatus) params.append('maritalStatus', filters.maritalStatus);
        if (filters.memberMethod) params.append('memberMethod', filters.memberMethod);
        if (filters.memberStatus) params.append('memberStatus', filters.memberStatus);
        if (filters.minAge) params.append('minAge', filters.minAge);
        if (filters.maxAge) params.append('maxAge', filters.maxAge);
      } else if (reportType === 'demographics') {
        endpoint = '/reports/demographics';
        const response = await api.get(`${endpoint}?${params.toString()}`);
        if (response.success) {
          setStatsData({ type: 'demographics', data: response.data });
          setShowStatsModal(true);
        }
        setLoading(false);
        return;
      } else if (reportType === 'familyStats') {
        endpoint = '/reports/family-statistics';
        const response = await api.get(`${endpoint}?${params.toString()}`);
        if (response.success) {
          setStatsData({ type: 'familyStats', data: response.data });
          setShowStatsModal(true);
        }
        setLoading(false);
        return;
      } else if (reportType === 'families') {
        endpoint = '/reports/families';
        params.append('format', filters.format);
      } else if (reportType === 'birthday') {
        endpoint = '/reports/birthdays';
        params.append('month', filters.month.toString());
      } else if (reportType === 'growth') {
        endpoint = '/reports/growth';
        params.append('startDate', filters.startDate);
        params.append('endDate', filters.endDate);
      }

      // For file downloads, use direct fetch with blob response
      const token = localStorage.getItem('accessToken');
      const headers = { Authorization: `Bearer ${token}` };
      const response = reportType === 'members'
        ? await fetch(`${API_BASE}${endpoint}`, {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.fromEntries(params)),
          })
        : await fetch(`${API_BASE}${endpoint}?${params.toString()}`, { headers });

      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `raport-${reportType}-${new Date().toISOString().split('T')[0]}.${filters.format === 'excel' ? 'xlsx' : 'csv'}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        notify.success('Raport descărcat cu succes!');
      } else {
        throw new Error('Eroare la generarea raportului');
      }
    } catch (error) {
      notify.error('Eroare la generarea raportului');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink mb-6 tracking-tight">Rapoarte</h1>

      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
        <div className="mb-6">
          <label htmlFor="reports-reportType" className="block text-sm font-semibold text-slate-800 mb-2">
            Tip Raport
          </label>
          <select id="reports-reportType"
            value={reportType}
            onChange={(e) => setReportType(e.target.value as any)}
            className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
          >
            {canExport && <option value="members">Lista Membri</option>}
            <option value="demographics">Demografice Membri</option>
            {canExport && <option value="birthday">Aniversări</option>}
            {canExport && <option value="growth">Creștere</option>}
            {canExport && <option value="families">Lista Familii</option>}
            <option value="familyStats">Statistici Familii</option>
          </select>
        </div>

        {reportType === 'members' && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                Format Export
              </label>
              <select
                value={filters.format}
                onChange={(e) => setFilters({ ...filters, format: e.target.value })}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              >
                <option value="excel">Excel (.xlsx)</option>
                <option value="csv">CSV</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                Căutare
              </label>
              <input
                type="text"
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                placeholder="Nume membru..."
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Gen
                </label>
                <select
                  value={filters.gender}
                  onChange={(e) => setFilters({ ...filters, gender: e.target.value })}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="">Toate</option>
                  <option value="M">Masculin</option>
                  <option value="F">Feminin</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Status Membru
                </label>
                <select
                  value={filters.isRegistered}
                  onChange={(e) => setFilters({ ...filters, isRegistered: e.target.value })}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="">Toți</option>
                  <option value="true">Membri înregistrați</option>
                  <option value="false">Aparținători</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                Status Membralitate
              </label>
              <select
                value={filters.memberStatus}
                onChange={(e) => setFilters({ ...filters, memberStatus: e.target.value })}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              >
                <option value="all">Toți</option>
                <option value="active">Activi</option>
                <option value="transfer">Transferați</option>
                <option value="excluded">Excluși</option>
                <option value="deceased">Decedați</option>
                <option value="manual">Manual</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Stare Civilă
                </label>
                <select
                  value={filters.maritalStatus}
                  onChange={(e) => setFilters({ ...filters, maritalStatus: e.target.value })}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="">Toate</option>
                  <option value="S">Necăsătorit/ă</option>
                  <option value="M">Căsătorit/ă</option>
                  <option value="W">Văduv/ă</option>
                  <option value="D">Divorțat/ă</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Metoda de Intrare
                </label>
                <select
                  value={filters.memberMethod}
                  onChange={(e) => setFilters({ ...filters, memberMethod: e.target.value })}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                >
                  <option value="">Toate</option>
                  <option value="B">Botez</option>
                  <option value="T">Transfer</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Vârstă Minimă
                </label>
                <input
                  type="number"
                  value={filters.minAge}
                  onChange={(e) => setFilters({ ...filters, minAge: e.target.value })}
                  placeholder="Ex: 18"
                  min="0"
                  max="120"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-2">
                  Vârstă Maximă
                </label>
                <input
                  type="number"
                  value={filters.maxAge}
                  onChange={(e) => setFilters({ ...filters, maxAge: e.target.value })}
                  placeholder="Ex: 65"
                  min="0"
                  max="120"
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {reportType === 'birthday' && (
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-2">
              Luna
            </label>
            <select
              value={filters.month}
              onChange={(e) => setFilters({ ...filters, month: parseInt(e.target.value) })}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {new Date(2000, i, 1).toLocaleString('ro-RO', { month: 'long' })}
                </option>
              ))}
            </select>
          </div>
        )}

        {reportType === 'growth' && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                Data Început
              </label>
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-2">
                Data Sfârșit
              </label>
              <input
                type="date"
                value={filters.endDate}
                onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
            </div>
          </div>
        )}

        {reportType === 'demographics' && (
          <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
            <p className="text-sm text-brand-ink">
              Acest raport va genera statistici demografice despre membrii bisericii,
              incluzând distribuția pe gen, vârstă, stare civilă, și metoda de intrare.
            </p>
          </div>
        )}

        {reportType === 'families' && (
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-2">
              Format Export
            </label>
            <select
              value={filters.format}
              onChange={(e) => setFilters({ ...filters, format: e.target.value })}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            >
              <option value="excel">Excel (.xlsx)</option>
              <option value="csv">CSV</option>
            </select>
          </div>
        )}

        {reportType === 'familyStats' && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <p className="text-sm text-green-800">
              Acest raport va genera statistici despre familii, incluzând numărul total de familii,
              mărimea medie a familiei, distribuția pe dimensiune, și statistici despre căsătorie.
            </p>
          </div>
        )}

        <button
          onClick={handleGenerateReport}
          disabled={loading}
          className="mt-6 w-full bg-brand text-white py-3 px-6 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300 transition"
        >
          {loading ? 'Se generează...' : 'Generează Raport'}
        </button>
      </div>

      {/* Statistics Modal */}
      {showStatsModal && statsData && (
        <Dialog onDismiss={() => {
          setShowStatsModal(false);
          setStatsData(null);
        }} expanded>
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex justify-between items-start mb-6">
                <h2 className="text-2xl font-bold text-slate-900">
                  {statsData.type === 'demographics' ? 'Statistici Demografice Membri' : 'Statistici Familii'}
                </h2>
                <button
                  aria-label="Închide" data-dismiss
                  className="text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              {statsData.type === 'demographics' && (
                <div className="space-y-6">
                  {/* Total Overview */}
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-brand-50 p-4 rounded-lg">
                      <p className="text-sm text-brand-ink font-medium">Total Membri</p>
                      <p className="text-3xl font-bold text-brand-ink">{statsData.data.totalMembers}</p>
                    </div>
                    <div className="bg-green-50 p-4 rounded-lg">
                      <p className="text-sm text-green-600 font-medium">Membri Înregistrați</p>
                      <p className="text-3xl font-bold text-green-900">{statsData.data.registeredMembers}</p>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-lg">
                      <p className="text-sm text-slate-600 font-medium">Aparținători</p>
                      <p className="text-3xl font-bold text-slate-900">{statsData.data.aparținători}</p>
                    </div>
                  </div>

                  {/* Gender Distribution */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <h3 className="font-semibold text-slate-900 mb-3">Distribuție Gen</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Masculin:</span>
                        <span className="font-bold text-slate-900">{statsData.data.gender.male}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Feminin:</span>
                        <span className="font-bold text-slate-900">{statsData.data.gender.female}</span>
                      </div>
                    </div>
                  </div>

                  {/* Age Groups */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <h3 className="font-semibold text-slate-900 mb-3">Grupe de Vârstă</h3>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">0-12 ani (Copii):</span>
                        <span className="font-bold text-slate-900">{statsData.data.ageGroups['0-12']}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">13-17 ani (Adolescenți):</span>
                        <span className="font-bold text-slate-900">{statsData.data.ageGroups['13-17']}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">18-35 ani (Tineri):</span>
                        <span className="font-bold text-slate-900">{statsData.data.ageGroups['18-35']}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">36-55 ani (Adulți):</span>
                        <span className="font-bold text-slate-900">{statsData.data.ageGroups['36-55']}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">56+ ani (Vârstnici):</span>
                        <span className="font-bold text-slate-900">{statsData.data.ageGroups['56+']}</span>
                      </div>
                    </div>
                  </div>

                  {/* Marital Status */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <h3 className="font-semibold text-slate-900 mb-3">Stare Civilă</h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Necăsătoriți:</span>
                        <span className="font-bold text-slate-900">{statsData.data.maritalStatus.single}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Căsătoriți:</span>
                        <span className="font-bold text-slate-900">{statsData.data.maritalStatus.married}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Văduvi:</span>
                        <span className="font-bold text-slate-900">{statsData.data.maritalStatus.widowed}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Divorțați:</span>
                        <span className="font-bold text-slate-900">{statsData.data.maritalStatus.divorced}</span>
                      </div>
                    </div>
                  </div>

                  {/* Membership Method */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <h3 className="font-semibold text-slate-900 mb-3">Metoda de Intrare</h3>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Botez:</span>
                        <span className="font-bold text-slate-900">{statsData.data.membershipMethod.baptism}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Transfer:</span>
                        <span className="font-bold text-slate-900">{statsData.data.membershipMethod.transfer}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">N/A:</span>
                        <span className="font-bold text-slate-900">{statsData.data.membershipMethod.notApplicable}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {statsData.type === 'familyStats' && (
                <div className="space-y-6">
                  {/* Total Overview */}
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-purple-50 p-4 rounded-lg">
                      <p className="text-sm text-purple-600 font-medium">Total Familii</p>
                      <p className="text-3xl font-bold text-purple-900">{statsData.data.totalFamilies}</p>
                    </div>
                    <div className="bg-brand-50 p-4 rounded-lg">
                      <p className="text-sm text-brand-ink font-medium">Cu Șef Familie</p>
                      <p className="text-3xl font-bold text-brand-ink">{statsData.data.familiesWithHead}</p>
                    </div>
                    <div className="bg-green-50 p-4 rounded-lg">
                      <p className="text-sm text-green-600 font-medium">Total Membri</p>
                      <p className="text-3xl font-bold text-green-900">{statsData.data.totalMembers}</p>
                    </div>
                  </div>

                  {/* Average Family Size */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <h3 className="font-semibold text-slate-900 mb-3">Mărimea Medie a Familiei</h3>
                    <p className="text-3xl font-bold text-slate-900">{statsData.data.avgFamilySize} membri</p>
                  </div>

                  {/* Family Size Distribution */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <h3 className="font-semibold text-slate-900 mb-3">Distribuție pe Dimensiune</h3>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">1 membru:</span>
                        <span className="font-bold text-slate-900">{statsData.data.sizeDistribution['1']} familii</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">2 membri:</span>
                        <span className="font-bold text-slate-900">{statsData.data.sizeDistribution['2']} familii</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">3 membri:</span>
                        <span className="font-bold text-slate-900">{statsData.data.sizeDistribution['3']} familii</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">4 membri:</span>
                        <span className="font-bold text-slate-900">{statsData.data.sizeDistribution['4']} familii</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">5+ membri:</span>
                        <span className="font-bold text-slate-900">{statsData.data.sizeDistribution['5+']} familii</span>
                      </div>
                    </div>
                  </div>

                  {/* Marriage Statistics */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4">
                    <h3 className="font-semibold text-slate-900 mb-3">Statistici Căsătorie</h3>
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Familii cu dată căsătorie:</span>
                        <span className="font-bold text-slate-900">{statsData.data.marriageStats.totalWithMarriageDate}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-600">Medie ani căsătorie:</span>
                        <span className="font-bold text-slate-900">{statsData.data.marriageStats.avgMarriageYears} ani</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-6 flex justify-end">
                <button
                  data-dismiss
                  className="bg-surface border border-line-strong text-slate-800 px-6 py-2 rounded-xl hover:bg-slate-50 min-h-12"
                >
                  Închide
                </button>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
