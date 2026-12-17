'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { legalApi, LegalDocument } from '@/lib/legalApi';
import ReactMarkdown from 'react-markdown';

type DocumentType = 'privacy_policy' | 'terms_of_service';

export default function LegalDocumentsPage() {
  const [activeTab, setActiveTab] = useState<DocumentType>('privacy_policy');
  const [documents, setDocuments] = useState<LegalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<LegalDocument | null>(null);
  const [formData, setFormData] = useState({
    version: '',
    content: '',
    effectiveDate: '',
  });

  useEffect(() => {
    loadDocuments();
  }, [activeTab]);

  const loadDocuments = async () => {
    setLoading(true);
    try {
      const response = await legalApi.getAllVersions(activeTab);
      if (response.success && response.data) {
        setDocuments(response.data);
      }
    } catch (error) {
      console.error('Failed to load documents:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const response = await legalApi.createDocument(activeTab, formData);
      if (response.success) {
        notify.success('Document creat cu succes!');
        setShowCreateModal(false);
        setFormData({ version: '', content: '', effectiveDate: '' });
        loadDocuments();
      } else {
        notify.error(response.message || 'Eroare la crearea documentului');
      }
    } catch (error) {
      notify.error('Eroare la crearea documentului');
    }
  };

  const handleUpdateDocument = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedDocument) return;

    try {
      const response = await legalApi.updateDocument(selectedDocument.id, {
        content: formData.content,
        effectiveDate: formData.effectiveDate || undefined,
      });
      if (response.success) {
        notify.success('Document actualizat cu succes!');
        setShowEditModal(false);
        setSelectedDocument(null);
        setFormData({ version: '', content: '', effectiveDate: '' });
        loadDocuments();
      } else {
        notify.error(response.message || 'Eroare la actualizarea documentului');
      }
    } catch (error) {
      notify.error('Eroare la actualizarea documentului');
    }
  };

  const handleDeleteDocument = async (id: number) => {
    if (!await confirmAction('Ștergi această versiune a documentului?', 'După ștergere, nu o mai poți recupera.', 'Șterge versiunea', true)) {
      return;
    }

    try {
      const response = await legalApi.deleteDocument(id);
      if (response.success) {
        notify.success('Document șters cu succes!');
        loadDocuments();
      } else {
        notify.error(response.message || 'Eroare la ștergerea documentului');
      }
    } catch (error: any) {
      notify.error(error.message || 'Eroare la ștergerea documentului. Poate fi șters doar dacă nu este încă în vigoare.');
    }
  };

  const openEditModal = (doc: LegalDocument) => {
    setSelectedDocument(doc);
    setFormData({
      version: doc.version,
      content: doc.content,
      effectiveDate: doc.effective_date.split('T')[0],
    });
    setShowEditModal(true);
  };

  const openPreviewModal = (doc: LegalDocument) => {
    setSelectedDocument(doc);
    setShowPreviewModal(true);
  };

  const isDocumentEffective = (doc: LegalDocument) => {
    return new Date(doc.effective_date) <= new Date();
  };

  const getDocumentTypeLabel = (type: DocumentType) => {
    return type === 'privacy_policy' ? 'Politica de Confidențialitate' : 'Termeni și Condiții';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6 flex-wrap gap-4">
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Documente Legale</h1>
        <button
          onClick={() => setShowCreateModal(true)}
          className="bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
        >
          + Creare Versiune Nouă
        </button>
      </div>

      {/* Tabs */}
      <div className="mb-6 border-b border-slate-200">
        <nav className="flex space-x-8">
          <button
            onClick={() => setActiveTab('privacy_policy')}
            className={`py-4 px-1 border-b-2 font-medium text-sm ${
              activeTab === 'privacy_policy'
                ? 'border-brand text-brand-ink'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
            }`}
          >
            Politica de Confidențialitate
          </button>
          <button
            onClick={() => setActiveTab('terms_of_service')}
            className={`py-4 px-1 border-b-2 font-medium text-sm ${
              activeTab === 'terms_of_service'
                ? 'border-brand text-brand-ink'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
            }`}
          >
            Termeni și Condiții
          </button>
        </nav>
      </div>

      {/* Documents List */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-line">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Versiune
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Data Intrării în Vigoare
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Creat La
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Status
              </th>
              <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Acțiuni
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-slate-200">
            {documents.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-4 text-center text-slate-500">
                  Niciun document găsit
                </td>
              </tr>
            ) : (
              documents.map((doc) => (
                <tr key={doc.id}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-900">
                    {doc.version}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                    {new Date(doc.effective_date).toLocaleDateString('ro-RO')}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                    {new Date(doc.created_at).toLocaleDateString('ro-RO')}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {isDocumentEffective(doc) ? (
                      <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">
                        În vigoare
                      </span>
                    ) : (
                      <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">
                        Viitor
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2">
                    <button
                      onClick={() => openPreviewModal(doc)}
                      className="text-brand-ink hover:text-brand-deep"
                    >
                      Previzualizare
                    </button>
                    {!isDocumentEffective(doc) && (
                      <>
                        <button
                          onClick={() => openEditModal(doc)}
                          className="text-indigo-600 hover:text-indigo-900"
                        >
                          Editare
                        </button>
                        <button
                          onClick={() => handleDeleteDocument(doc.id)}
                          className="text-red-600 hover:text-red-900"
                        >
                          Ștergere
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <Dialog onDismiss={() => {
          setShowCreateModal(false);
          setFormData({ version: '', content: '', effectiveDate: '' });
        }} protectChanges expanded>
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-2xl font-bold mb-4">
              Creare Versiune Nouă - {getDocumentTypeLabel(activeTab)}
            </h2>
            <form onSubmit={handleCreateDocument} className="space-y-4">
              <div>
                <label htmlFor="documents-version" className="block text-sm font-semibold text-slate-800 mb-2">
                  Versiune *
                </label>
                <input id="documents-version"
                  type="text"
                  value={formData.version}
                  onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                  required
                  placeholder="Ex: 1.1, 2.0, etc."
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="documents-effectiveDate" className="block text-sm font-semibold text-slate-800 mb-2">
                  Data Intrării în Vigoare *
                </label>
                <input id="documents-effectiveDate"
                  type="date"
                  value={formData.effectiveDate}
                  onChange={(e) => setFormData({ ...formData, effectiveDate: e.target.value })}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="documents-content" className="block text-sm font-semibold text-slate-800 mb-2">
                  Conținut (Markdown) *
                </label>
                <textarea id="documents-content"
                  value={formData.content}
                  onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                  required
                  rows={15}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 font-mono text-sm focus:outline-none"
                  placeholder="Scrieți conținutul documentului în format Markdown..."
                />
                <p className="mt-2 text-sm text-slate-500">
                  Folosiți sintaxa Markdown pentru formatare (# pentru titluri, ** pentru bold, etc.)
                </p>
              </div>

              <div data-actions className="flex justify-end gap-4 pt-4">
                <button
                  type="button"
                  data-dismiss
                  className="px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 min-h-12"
                >
                  Anulare
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep min-h-12"
                >
                  Creare Document
                </button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {/* Edit Modal */}
      {showEditModal && selectedDocument && (
        <Dialog onDismiss={() => {
          setShowEditModal(false);
          setSelectedDocument(null);
          setFormData({ version: '', content: '', effectiveDate: '' });
        }} protectChanges expanded>
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-2xl font-bold mb-4">
              Editare Document - Versiune {selectedDocument.version}
            </h2>
            <form onSubmit={handleUpdateDocument} className="space-y-4">
              <div>
                <label htmlFor="documents-version-2" className="block text-sm font-semibold text-slate-800 mb-2">
                  Versiune (read-only)
                </label>
                <input id="documents-version-2"
                  type="text"
                  value={formData.version}
                  disabled
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="documents-effectiveDate-2" className="block text-sm font-semibold text-slate-800 mb-2">
                  Data Intrării în Vigoare
                </label>
                <input id="documents-effectiveDate-2"
                  type="date"
                  value={formData.effectiveDate}
                  onChange={(e) => setFormData({ ...formData, effectiveDate: e.target.value })}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="documents-content-2" className="block text-sm font-semibold text-slate-800 mb-2">
                  Conținut (Markdown) *
                </label>
                <textarea id="documents-content-2"
                  value={formData.content}
                  onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                  required
                  rows={15}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 font-mono text-sm focus:outline-none"
                />
              </div>

              <div data-actions className="flex justify-end gap-4 pt-4">
                <button
                  type="button"
                  data-dismiss
                  className="px-4 py-2 bg-surface border border-line-strong text-slate-800 rounded-xl hover:bg-slate-50 min-h-12"
                >
                  Anulare
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep min-h-12"
                >
                  Salvare Modificări
                </button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {/* Preview Modal */}
      {showPreviewModal && selectedDocument && (
        <Dialog onDismiss={() => {
          setShowPreviewModal(false);
          setSelectedDocument(null);
        }} expanded>
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-2xl font-bold">
                Previzualizare - {getDocumentTypeLabel(selectedDocument.document_type)} v{selectedDocument.version}
              </h2>
              <button
                aria-label="Închide" data-dismiss
                className="text-slate-500 hover:text-slate-700"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="border-t pt-4">
              <div className="prose max-w-none">
                <ReactMarkdown>{selectedDocument.content}</ReactMarkdown>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
