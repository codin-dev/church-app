'use client';

import { useState } from 'react';
import Link from 'next/link';
import { diagnosticsApi, EmptyFamily } from '@/lib/api/diagnostics';
import { CircleCheck, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';

export default function EmptyFamilies() {
  const [loading, setLoading] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [families, setFamilies] = useState<EmptyFamily[]>([]);

  const loadEmptyFamilies = async () => {
    setLoading(true);
    try {
      const result = await diagnosticsApi.getEmptyFamilies();
      setFamilies(result);
      setHasRun(true);
    } catch (error) {
      console.error('Failed to load empty families:', error);
      alert('Eroare la încărcarea familiilor fără membri activi');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFamily = async (family: EmptyFamily) => {
    if (!confirm(`Sigur doriți să ștergeți familia "${family.family_name}"?\n\nAceastă acțiune va șterge:\n- Familia din sistem\n- Toate relațiile cu membrii inactivi\n\nAceastă acțiune este permanentă!`)) {
      return;
    }

    try {
      await diagnosticsApi.deleteFamily(family.id);
      alert('Familia a fost ștearsă cu succes!');
      // Reload the list
      await loadEmptyFamilies();
    } catch (error) {
      console.error('Failed to delete family:', error);
      alert('Eroare la ștergerea familiei');
    }
  };

  if (!hasRun) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-600 mb-4">
          Apăsați butonul pentru a găsi familii care nu mai au membri activi.
        </p>
        <button
          onClick={loadEmptyFamilies}
          disabled={loading}
          className="bg-brand text-white px-6 py-3 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300"
        >
          {loading ? 'Se verifică...' : 'Verifică Familii Goale'}
        </button>
      </div>
    );
  }

  if (families.length === 0) {
    return (
      <div className="text-center py-8">
        <div className="bg-green-50 border border-green-200 rounded-lg p-6 inline-block">
          <p className="text-green-800 font-semibold"><CircleCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Nu s-au găsit familii fără membri activi!</p>
          <p className="text-green-700 text-sm mt-2">
            Toate familiile au cel puțin un membru activ.
          </p>
        </div>
        <button
          onClick={loadEmptyFamilies}
          disabled={loading}
          className="mt-4 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
        >
          <RefreshCw className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Verifică din nou
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-yellow-50 border-l-4 border-yellow-500 p-4">
        <p className="text-sm text-yellow-800">
          <strong>Atenție:</strong> S-au găsit {families.length} familii fără membri activi.
          Aceste familii pot fi șterse din sistem deoarece toți membrii lor sunt inactivi
          (transferați, excluși, decedați, etc.).
        </p>
      </div>

      {families.map((family) => (
        <div key={family.id} className="border border-slate-300 rounded-2xl p-6 bg-white shadow-sm">
          <div className="mb-4 bg-orange-50 border-l-4 border-orange-500 p-3 rounded">
            <p className="text-sm text-orange-800">
              <strong><TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Familie Goală:</strong> {family.reason}
            </p>
            <p className="text-lg font-bold text-orange-900 mt-2">
              {family.family_name}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <span className="text-slate-600 text-sm">ID Familie:</span>
              <p className="font-medium">{family.id}</p>
            </div>
            <div>
              <span className="text-slate-600 text-sm">Șef de Familie:</span>
              <p className="font-medium">{family.head_name || 'N/A'}</p>
            </div>
            <div>
              <span className="text-slate-600 text-sm">Total Membri:</span>
              <p className="font-medium">{family.total_members}</p>
            </div>
            <div>
              <span className="text-slate-600 text-sm">Membri Inactivi:</span>
              <p className="font-medium text-orange-600">{family.inactive_members}</p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <Link
              href={`/dashboard/families`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-ink hover:underline text-sm"
            >
              Vezi în lista de familii →
            </Link>

            <button
              onClick={() => handleDeleteFamily(family)}
              className="bg-surface border border-red-200 text-red-700 px-4 py-2 rounded-xl hover:bg-red-50 font-semibold flex items-center gap-2 min-h-12"
            >
              <Trash2 className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Șterge Familie
            </button>
          </div>

          <div className="mt-4 bg-brand-50 border border-brand-200 rounded p-3">
            <p className="text-sm text-brand-ink">
              <strong>Info:</strong> Ștergerea familiei va elimina definitiv familia și toate
              relațiile cu membrii inactivi. Această acțiune nu poate fi anulată.
            </p>
          </div>
        </div>
      ))}

      <div className="text-center pt-4">
        <button
          onClick={loadEmptyFamilies}
          disabled={loading}
          className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
        >
          <RefreshCw className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Verifică din nou
        </button>
      </div>
    </div>
  );
}
