'use client';

import { useState, useEffect } from 'react';
import { legalApi, LegalDocument } from '@/lib/legalApi';
import ReactMarkdown from 'react-markdown';
import Link from 'next/link';

export default function TermsOfServicePage() {
  const [document, setDocument] = useState<LegalDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadDocument();
  }, []);

  const loadDocument = async () => {
    try {
      const response = await legalApi.getTermsOfService();
      if (response.success && response.data) {
        setDocument(response.data);
      }
    } catch (err) {
      setError('Eroare la încărcarea documentului');
      console.error('Failed to load terms of service:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <h1 className="font-display text-2xl font-semibold text-ink mb-4 tracking-tight">Eroare</h1>
          <p className="text-slate-600 mb-4">{error || 'Documentul nu a fost găsit'}</p>
          <Link href="/" className="text-brand-ink hover:text-brand-deep">
            Înapoi la pagina principală
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12">
      <div className="max-w-4xl mx-auto px-4">
        <div className="bg-white rounded-2xl shadow-lg p-8">
          <div className="mb-6">
            <Link href="/" className="text-brand-ink hover:text-brand-deep text-sm">
              ← Înapoi la pagina principală
            </Link>
          </div>

          <div className="prose prose-slate max-w-none">
            <ReactMarkdown>{document.content}</ReactMarkdown>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-200">
            <p className="text-sm text-slate-600">
              Versiune: {document.version}
            </p>
            <p className="text-sm text-slate-600">
              Data intrării în vigoare: {new Date(document.effective_date).toLocaleDateString('ro-RO')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
