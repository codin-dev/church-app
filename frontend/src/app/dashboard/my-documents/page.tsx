'use client';

import ListStatus from '@/components/ui/ListStatus';
import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { documentApi, Document } from '@/lib/documentApi';
import { useAuth } from '@/contexts/AuthContext';
import { Download, FileText } from 'lucide-react';
import MyLettersSection from '@/components/letters/MyLettersSection';

const CATEGORIES = [
  { value: 'acte_identitate', label: 'Acte Identitate' },
  { value: 'adeverinte', label: 'Adeverințe' },
  { value: 'alte_documente', label: 'Alte Documente' },
];

export default function MyDocumentsPage() {
  const { loading: authLoading } = useAuth();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('');

  useEffect(() => {
    // Wait for auth to load
    if (authLoading) return;

    loadDocuments();
  }, [authLoading]);

  const loadDocuments = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await documentApi.getMyDocuments();
      if (response.success) {
        setDocuments(response.data);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ro-RO', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getCategoryLabel = (category: string) => {
    return CATEGORIES.find(c => c.value === category)?.label || category;
  };

  const filteredDocuments = selectedCategory
    ? documents.filter(doc => doc.category === selectedCategory)
    : documents;

  const handleDownload = async (documentId: number, filename: string) => {
    try {
      await documentApi.downloadDocument(documentId, filename);
    } catch (error: any) {
      console.error('Download failed:', error);
      notify.error(error.message || 'Eroare la descărcarea documentului');
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6 flex-wrap gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">
            Documentele Mele
          </h1>
          <p className="text-slate-600 mt-2">
            Vizualizează documentele tale încărcate de administrator
          </p>
        </div>
      </div>

      <MyLettersSection />

      {/* Filter Section */}
      <div className="bg-white rounded-2xl shadow-sm p-4 mb-6 border border-line">
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setSelectedCategory('')}
            className={`px-4 py-2 rounded-xl transition ${
              selectedCategory === '' ? 'bg-brand text-white' : 'bg-surface border border-line-strong text-slate-800 hover:bg-slate-50'
            } min-h-12`}
          >
            Toate ({documents.length})
          </button>
          {CATEGORIES.map(cat => {
            const count = documents.filter(d => d.category === cat.value).length;
            return (
              <button
                key={cat.value}
                onClick={() => setSelectedCategory(cat.value)}
                className={`px-4 py-2 rounded-xl transition ${
                  selectedCategory === cat.value ? 'bg-brand text-white' : 'bg-surface border border-line-strong text-slate-800 hover:bg-slate-50'
                } min-h-12`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Documents List */}
      <div className="bg-white rounded-2xl shadow-sm border border-line">
        {loading || loadFailed ? (
          <ListStatus loading={loading} message="Nu am putut încărca documentele." retry={loadDocuments} />
        ) : filteredDocuments.length === 0 ? (
          <div className="text-center py-12">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-ink"><FileText className="h-7 w-7" aria-hidden="true" /></div>
            <p className="text-slate-600 text-lg">
              {selectedCategory ? 'Nu există documente în această categorie' : 'Nu ai documente încărcate'}
            </p>
            <p className="text-slate-500 text-sm mt-2">
              Documentele vor fi încărcate de către administratorul bisericii
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="record-table w-full">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Nume Fișier</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Categorie</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Descriere</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Mărime</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Data Încărcării</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em]">Acțiuni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredDocuments.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4 text-sm text-slate-900">
                      {doc.original_name}
                    </td>
                    <td data-field="Categorie" className="px-6 py-4 text-sm">
                      <span className="px-2 py-1 bg-brand-100 text-brand-ink rounded-full text-xs">
                        {getCategoryLabel(doc.category)}
                      </span>
                    </td>
                    <td data-field="Descriere" className="px-6 py-4 text-sm text-slate-600">
                      {doc.description || '-'}
                    </td>
                    <td data-field="Mărime" className="px-6 py-4 text-sm text-slate-600">
                      {formatFileSize(doc.file_size)}
                    </td>
                    <td data-field="Încărcat la" className="px-6 py-4 text-sm text-slate-600">
                      {formatDate(doc.uploaded_at)}
                    </td>
                    <td className="actions px-6 py-4 text-sm">
                      <button
                        onClick={() => handleDownload(doc.id, doc.original_name)}
                        className="text-brand-ink hover:text-brand-deep font-medium inline-flex items-center gap-1"
                      >
                        <Download className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Descarcă
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Info Box */}
      {!loading && documents.length > 0 && (
        <div className="mt-6 bg-brand-50 border border-brand-200 rounded-lg p-4">
          <div className="flex items-start">
            <div className="text-brand-ink text-xl mr-3">ℹ️</div>
            <div>
              <p className="text-sm text-brand-ink font-medium">
                Informații despre documente
              </p>
              <p className="text-sm text-brand-ink mt-1">
                Aceste documente sunt confidențiale și au fost încărcate de administratorul bisericii.
                Pentru modificări sau ștergeri, contactați administratorul.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
