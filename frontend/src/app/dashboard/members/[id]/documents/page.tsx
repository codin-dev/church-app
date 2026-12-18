'use client';

import ListStatus from '@/components/ui/ListStatus';
import { FieldError } from '@/components/feedback/FieldError';
import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { documentApi, Document } from '@/lib/documentApi';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';

const CATEGORIES = [
  { value: 'acte_identitate', label: 'Acte Identitate' },
  { value: 'adeverinte', label: 'Adeverințe' },
  { value: 'alte_documente', label: 'Alte Documente' },
];

export default function MemberDocumentsPage() {
  const params = useParams();
  const router = useRouter();
  const { loading: authLoading, hasPermission } = useAuth();
  const memberId = parseInt(params.id as string);

  const [validation, setValidation] = useState('');
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [description, setDescription] = useState('');
  const [uploadCategory, setUploadCategory] = useState('acte_identitate');

  const canManageDocuments = hasPermission('manage_documents');

  useEffect(() => {
    // Wait for auth to load
    if (authLoading) return;

    if (!canManageDocuments) {
      router.push('/dashboard');
      return;
    }
    loadDocuments();
  }, [selectedCategory, canManageDocuments, authLoading]);

  const loadDocuments = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await documentApi.getMemberDocuments(
        memberId,
        selectedCategory || undefined
      );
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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValidation('');
    setSelectedFile(null);
    const file = e.target.files?.[0];
    if (file) {
      // Check file size (20MB limit on client side)
      if (file.size > 20 * 1024 * 1024) {
        e.target.value = '';
        setValidation('Fișierul este prea mare. Mărimea maximă: 20MB');
        return;
      }
      setSelectedFile(file);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setValidation('Selectați un fișier');
      return;
    }

    setUploading(true);
    try {
      await documentApi.uploadDocument(
        memberId,
        selectedFile,
        uploadCategory,
        description || undefined
      );
      notify.success('Document încărcat cu succes');
      setSelectedFile(null);
      setDescription('');
      loadDocuments();
    } catch (error: any) {
      console.error('Upload failed:', error);
      notify.error(error.message || 'Eroare la încărcarea documentului');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (documentId: number, filename: string) => {
    try {
      await documentApi.downloadDocument(documentId, filename);
    } catch (error: any) {
      console.error('Download failed:', error);
      notify.error(error.message || 'Eroare la descărcarea documentului');
    }
  };

  const handleDelete = async (documentId: number) => {
    if (!await confirmAction('Ștergi documentul?', 'Fișierul va fi șters din dosarul membrului.', 'Șterge documentul', true)) {
      return;
    }

    try {
      await documentApi.deleteDocument(documentId);
      notify.success('Document șters cu succes');
      loadDocuments();
    } catch (error: any) {
      console.error('Delete failed:', error);
      notify.error(error.message || 'Eroare la ștergerea documentului');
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

  if (!canManageDocuments) {
    return null;
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6 flex-wrap gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">
            Documente Membru
          </h1>
          <p className="text-slate-600 mt-2">
            Gestionează documentele membrului
          </p>
        </div>
        <Link
          href={`/dashboard/members/${memberId}`}
          className="bg-surface border border-line-strong text-slate-800 px-6 py-2 rounded-xl hover:bg-slate-50 transition min-h-12"
        >
          ← Înapoi la Profil
        </Link>
      </div>

      {/* Upload Section */}
      <div className="bg-white rounded-2xl shadow-sm p-6 mb-6 border border-line">
        <h2 className="text-xl font-bold mb-4">Încarcă Document Nou</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="documents-uploadCategory" className="block text-sm font-semibold text-slate-800 mb-2">
              Categorie *
            </label>
            <select id="documents-uploadCategory"
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            >
              {CATEGORIES.map(cat => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="member-file" className="block text-sm font-semibold text-slate-800 mb-2">
              Fișier * (max 20 MB)
            </label>
            <input
              id="member-file" type="file" aria-describedby="file-error" aria-invalid={!!validation}
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
              onChange={handleFileSelect}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            />
            <FieldError id="file-error" message={validation} />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="documents-description" className="block text-sm font-semibold text-slate-800 mb-2">
              Descriere (opțional)
            </label>
            <textarea id="documents-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              placeholder="ex: Buletin de identitate"
            />
          </div>
        </div>

        {selectedFile && (
          <div className="mt-4 p-3 bg-brand-50 rounded-lg">
            <p className="text-sm text-slate-700">
              <strong>Fișier selectat:</strong> {selectedFile.name} ({formatFileSize(selectedFile.size)})
            </p>
          </div>
        )}

        <button
          onClick={handleUpload}
          disabled={!selectedFile || uploading}
          className="mt-4 bg-brand text-white px-6 py-2 rounded-xl hover:bg-brand-deep disabled:bg-brand-300 transition min-h-12"
        >
          {uploading ? 'Se încarcă...' : 'Încarcă Document'}
        </button>
      </div>

      {/* Filter Section */}
      <div className="bg-white rounded-2xl shadow-sm p-4 mb-6 border border-line">
        <div className="flex gap-2">
          <button
            onClick={() => setSelectedCategory('')}
            className={`px-4 py-2 rounded-xl transition ${
              selectedCategory === '' ? 'bg-brand text-white' : 'bg-surface border border-line-strong text-slate-800 hover:bg-slate-50'
            } min-h-12`}
          >
            Toate
          </button>
          {CATEGORIES.map(cat => (
            <button
              key={cat.value}
              onClick={() => setSelectedCategory(cat.value)}
              className={`px-4 py-2 rounded-xl transition ${
                selectedCategory === cat.value ? 'bg-brand text-white' : 'bg-surface border border-line-strong text-slate-800 hover:bg-slate-50'
              } min-h-12`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Documents List */}
      <div className="bg-white rounded-2xl shadow-sm border border-line">
        {loading || loadFailed ? (
          <ListStatus loading={loading} message="Nu am putut încărca documentele." retry={loadDocuments} />
        ) : documents.length === 0 ? (
          <p className="text-center text-slate-600 py-8">Nu există documente</p>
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
                {documents.map((doc) => (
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
                    <td className="actions px-6 py-4 text-sm space-x-3">
                      <button
                        onClick={() => handleDownload(doc.id, doc.original_name)}
                        className="text-brand-ink hover:text-brand-deep font-medium"
                      >
                        Descarcă
                      </button>
                      <button
                        onClick={() => handleDelete(doc.id)}
                        className="text-red-600 hover:text-red-800 font-medium"
                      >
                        Șterge
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
