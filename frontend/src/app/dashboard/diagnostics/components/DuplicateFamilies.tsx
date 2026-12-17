'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import Link from 'next/link';
import { diagnosticsApi, DuplicateFamilyGroup } from '@/lib/api/diagnostics';
import { CircleCheck, RefreshCw, TriangleAlert } from 'lucide-react';

export default function DuplicateFamilies() {
  const [loading, setLoading] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateFamilyGroup[]>([]);
  const [mergingGroupId, setMergingGroupId] = useState<string | null>(null);
  const [changeHeadOptions, setChangeHeadOptions] = useState<Record<string, boolean>>({});

  const loadDuplicates = async () => {
    setLoading(true);
    try {
      const result = await diagnosticsApi.getDuplicateFamilies();
      setDuplicates(result);
      setHasRun(true);
    } catch (error) {
      console.error('Failed to load duplicate families:', error);
      notify.error('Eroare la încărcarea familiilor duplicate');
    } finally {
      setLoading(false);
    }
  };

  const handleMergeFamilies = async (
    keepFamilyId: number,
    removeFamilyId: number,
    groupId: string,
    spouseId: number | null
  ) => {
    const changeHead = changeHeadOptions[`${groupId}-${keepFamilyId}`] || false;

    if (!await confirmAction('Unești cele două familii?',
      `Membrii familiei cu ID-ul ${removeFamilyId} vor trece în familia cu ID-ul ${keepFamilyId}. Prima familie va fi ștearsă.\n` +
      (changeHead && spouseId ? `\nNoul cap de familie va fi soțul sau soția (ID ${spouseId}).` : ''), 'Unește', true)) {
      return;
    }

    setMergingGroupId(groupId);
    try {
      await diagnosticsApi.mergeFamilies(
        keepFamilyId,
        removeFamilyId,
        changeHead && spouseId ? spouseId : undefined
      );
      notify.success('Familiile au fost unite cu succes!');

      // Remove the merged group from the list
      setDuplicates(prev => prev.filter(g => g.duplicateId !== groupId));

      // Clear the checkbox state
      delete changeHeadOptions[`${groupId}-${keepFamilyId}`];
    } catch (error) {
      console.error('Failed to merge families:', error);
      notify.error('Eroare la unirea familiilor');
    } finally {
      setMergingGroupId(null);
    }
  };

  const toggleChangeHead = (groupId: string, familyId: number) => {
    const key = `${groupId}-${familyId}`;
    setChangeHeadOptions(prev => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  if (!hasRun) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-600 mb-4">
          Apăsați butonul pentru a găsi familii duplicate (soți care sunt în familii separate).
        </p>
        <button
          onClick={loadDuplicates}
          disabled={loading}
          className="bg-brand text-white px-6 py-3 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300"
        >
          {loading ? 'Se verifică...' : 'Verifică Familii Duplicate'}
        </button>
      </div>
    );
  }

  if (duplicates.length === 0) {
    return (
      <div className="text-center py-8">
        <div className="bg-green-50 border border-green-200 rounded-lg p-6 inline-block">
          <p className="text-green-800 font-semibold"><CircleCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Nu s-au găsit familii duplicate!</p>
          <p className="text-green-700 text-sm mt-2">Toate familiile sunt configurate corect.</p>
        </div>
        <button
          onClick={loadDuplicates}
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
          <strong>Atenție:</strong> S-au găsit {duplicates.length} {duplicates.length === 1 ? 'familie duplicată' : 'familii duplicate'}.
          Alegeți care familie doriți să păstrați pentru fiecare caz.
        </p>
      </div>

      {duplicates.map((group) => (
        <div key={group.duplicateId} className="border border-slate-300 rounded-2xl p-6 bg-white shadow-sm">
          <div className="mb-4 bg-yellow-50 border-l-4 border-yellow-500 p-3 rounded">
            <p className="text-sm text-yellow-800">
              <strong><TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Familii Duplicate:</strong> {group.reason}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {group.families.map((family, index) => {
              const changeHeadKey = `${group.duplicateId}-${family.id}`;
              const isChangeHeadChecked = changeHeadOptions[changeHeadKey] || false;

              return (
                <div
                  key={family.id}
                  className="border border-slate-200 rounded-lg p-4 bg-slate-50 relative"
                >
                  <div className="absolute top-2 right-2">
                    <span className="bg-brand-100 text-brand-ink text-xs px-2 py-1 rounded">
                      Opțiune {index + 1}
                    </span>
                  </div>

                  <Link
                    href={`/dashboard/families/${family.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block mb-3 hover:underline"
                  >
                    <h4 className="text-lg font-bold text-brand-ink">
                      {family.family_name} →
                    </h4>
                  </Link>

                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="text-slate-600">Cap familie:</span>
                      <p className="font-medium">
                        {family.head_name || 'N/A'} {family.head_gender ? `(${family.head_gender === 'M' ? 'Bărbat' : 'Femeie'})` : ''}
                      </p>
                    </div>

                    {family.spouse_name && (
                      <div>
                        <span className="text-slate-600">Soț/Soție:</span>
                        <p className="font-medium">{family.spouse_name}</p>
                      </div>
                    )}

                    <div>
                      <span className="text-slate-600">Număr membri:</span>
                      <p className="font-medium">{family.member_count}</p>
                    </div>

                    <div className="text-xs text-slate-500 pt-2 border-t">
                      ID Familie: {family.id}
                    </div>
                  </div>

                  {family.spouse_id && (
                    <div className="mt-3 pt-3 border-t">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChangeHeadChecked}
                          onChange={() => toggleChangeHead(group.duplicateId, family.id)}
                          className="w-4 h-4 text-brand-ink rounded focus:ring-2 focus:ring-focus"
                        />
                        <span className="text-sm text-slate-700">
                          Schimbă cap familie la soț/soție
                        </span>
                      </label>
                    </div>
                  )}

                  <button
                    onClick={() => {
                      const otherFamily = group.families.find(f => f.id !== family.id);
                      if (otherFamily) {
                        handleMergeFamilies(family.id, otherFamily.id, group.duplicateId, family.spouse_id);
                      }
                    }}
                    disabled={mergingGroupId === group.duplicateId}
                    className="mt-4 w-full bg-green-600 text-white py-2 rounded-lg font-semibold hover:bg-green-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
                  >
                    {mergingGroupId === group.duplicateId ? 'Se unește...' : 'Păstrează această familie'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <div className="text-center pt-4">
        <button
          onClick={loadDuplicates}
          disabled={loading}
          className="bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
        >
          <RefreshCw className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Verifică din nou
        </button>
      </div>
    </div>
  );
}
