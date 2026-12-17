'use client';

import { notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import ContactMenu from '@/components/ui/ContactMenu';
import Link from 'next/link';
import { diagnosticsApi, DuplicateContactGroup } from '@/lib/api/diagnostics';
import { CircleCheck, RefreshCw, TriangleAlert } from 'lucide-react';

interface Props {
  type: 'phone' | 'email';
}

export default function DuplicateContacts({ type }: Props) {
  const [loading, setLoading] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateContactGroup[]>([]);

  const title = type === 'phone' ? 'Numere Telefon Duplicate' : 'Email-uri Duplicate';
  const buttonText = type === 'phone' ? 'Verifică Numere Telefon' : 'Verifică Email-uri';
  const contactLabel = type === 'phone' ? 'Număr Telefon' : 'Email';

  const loadDuplicates = async () => {
    setLoading(true);
    try {
      const result = type === 'phone'
        ? await diagnosticsApi.getDuplicatePhones()
        : await diagnosticsApi.getDuplicateEmails();
      setDuplicates(result);
      setHasRun(true);
    } catch (error) {
      console.error(`Failed to load duplicate ${type}s:`, error);
      notify.error(`Eroare la încărcarea ${type === 'phone' ? 'numerelor duplicate' : 'email-urilor duplicate'}`);
    } finally {
      setLoading(false);
    }
  };

  if (!hasRun) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-600 mb-4">
          Apăsați butonul pentru a găsi {type === 'phone' ? 'numere de telefon' : 'adrese de email'} duplicate.
        </p>
        <button
          onClick={loadDuplicates}
          disabled={loading}
          className="bg-brand text-white px-6 py-3 rounded-xl font-semibold hover:bg-brand-deep disabled:bg-brand-300"
        >
          {loading ? 'Se verifică...' : buttonText}
        </button>
      </div>
    );
  }

  if (duplicates.length === 0) {
    return (
      <div className="text-center py-8">
        <div className="bg-green-50 border border-green-200 rounded-lg p-6 inline-block">
          <p className="text-green-800 font-semibold"><CircleCheck className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Nu s-au găsit {type === 'phone' ? 'numere duplicate' : 'email-uri duplicate'}!</p>
          <p className="text-green-700 text-sm mt-2">
            Toate {type === 'phone' ? 'numerele de telefon' : 'adresele de email'} sunt unice.
          </p>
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
          <strong>Atenție:</strong> S-au găsit {duplicates.length} {type === 'phone' ? 'numere de telefon' : 'adrese de email'} duplicate.
          Fiecare {type === 'phone' ? 'număr' : 'email'} ar trebui să fie unic per membru.
        </p>
      </div>

      {duplicates.map((group) => (
        <div key={group.duplicateId} className="border border-slate-300 rounded-2xl p-6 bg-white shadow-sm">
          <div className="mb-4 bg-red-50 border-l-4 border-red-500 p-3 rounded">
            <p className="text-sm text-red-800">
              <strong><TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />{contactLabel} Duplicat:</strong> {group.reason}
            </p>
            <p className="text-lg font-mono font-bold text-red-900 mt-2">
              {group.contactValue}
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-700 mb-2">
              Membri care folosesc acest {type === 'phone' ? 'număr' : 'email'}:
            </h4>

            {group.members.map((member, index) => (
              <div
                key={member.id}
                className="border border-slate-200 rounded-lg p-4 bg-slate-50 flex items-center justify-between"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <Link
                      href={`/dashboard/members/${member.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-ink hover:underline font-medium text-lg"
                    >
                      {member.full_name} →
                    </Link>
                    {member.is_registered_member && (
                      <span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded">
                        ✓ Membru Înregistrat
                      </span>
                    )}
                    <span className="bg-brand-100 text-brand-ink text-xs px-2 py-1 rounded">
                      #{index + 1}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                    {member.email && (
                      <div>
                        <span className="text-slate-600">Email:</span>
                        <ContactMenu kind="email" value={member.email} className="font-medium text-brand-ink" />
                      </div>
                    )}
                    {member.phone_number && (
                      <div>
                        <span className="text-slate-600">Telefon:</span>
                        <ContactMenu kind="phone" value={member.phone_number} className="font-medium text-brand-ink" />
                      </div>
                    )}
                    {member.family_name && (
                      <div>
                        <span className="text-slate-600">Familie:</span>
                        <p className="font-medium">{member.family_name}</p>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-600">ID Membru:</span>
                      <p className="font-medium">{member.id}</p>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 bg-brand-50 border border-brand-200 rounded p-3">
            <p className="text-sm text-brand-ink">
              <strong>Rezolvare:</strong> Accesați fiecare membru și actualizați {type === 'phone' ? 'numărul de telefon' : 'email-ul'}
              pentru a fi unic. Doar un membru ar trebui să păstreze acest {type === 'phone' ? 'număr' : 'email'}.
            </p>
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
