'use client';

import { ClipboardList, TriangleAlert } from 'lucide-react';

export interface AccountCredentials {
  email: string;
  password: string;
  roleNote: string | null;
}

interface AccountCredentialsModalProps {
  credentials: AccountCredentials;
  onClose: () => void;
}

function copyToClipboard(text: string, label: string) {
  navigator.clipboard.writeText(text);
  alert(`${label} copiat în clipboard!`);
}

/** Shows the e-mail and temporary password of an account just created for a member */
export default function AccountCredentialsModal({ credentials, onClose }: AccountCredentialsModalProps) {
  return (
    <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg max-w-md w-full">
        <div className="p-6">
          <div className="flex justify-between items-start mb-4">
            <h2 className="text-xl font-bold text-green-900">✓ Cont Creat cu Succes!</h2>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600"
            >
              ✕
            </button>
          </div>

          <p className="text-sm text-slate-600 mb-4">
            Contul a fost creat cu succes. Salvați aceste credențiale și trimiteți-le membrului.
          </p>

          <div className="space-y-4">
            <div className="bg-slate-50 p-4 rounded-lg">
              <div className="flex justify-between items-center mb-2">
                <label className="text-sm font-medium text-slate-700">Email</label>
                <button
                  onClick={() => copyToClipboard(credentials.email, 'Email')}
                  className="text-brand-ink hover:text-brand-deep text-xs font-medium"
                >
                  <ClipboardList className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Copiază
                </button>
              </div>
              <p className="font-mono text-sm bg-white p-2 rounded border border-slate-200 break-all">
                {credentials.email}
              </p>
            </div>

            <div className="bg-slate-50 p-4 rounded-lg">
              <div className="flex justify-between items-center mb-2">
                <label className="text-sm font-medium text-slate-700">Parolă Temporară</label>
                <button
                  onClick={() => copyToClipboard(credentials.password, 'Parola')}
                  className="text-brand-ink hover:text-brand-deep text-xs font-medium"
                >
                  <ClipboardList className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" />Copiază
                </button>
              </div>
              <p className="font-mono text-sm bg-white p-2 rounded border border-slate-200 break-all">
                {credentials.password}
              </p>
            </div>
          </div>

          <div className="mt-6 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
            <p className="text-xs text-yellow-800">
              <TriangleAlert className="inline h-4 w-4 -mt-0.5 mr-1.5" aria-hidden="true" /><strong>Important:</strong> Membrul trebuie să își schimbe parola la prima autentificare.
            </p>
          </div>
          {credentials.roleNote && (
            <div className="mt-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-sm text-slate-800">{credentials.roleNote}</p>
            </div>
          )}

          <div className="mt-6 flex gap-2">
            <button
              onClick={() => {
                copyToClipboard(`Email: ${credentials.email}\nParolă: ${credentials.password}`, 'Credențiale');
              }}
              className="flex-1 bg-brand text-white px-4 py-2 rounded-xl hover:bg-brand-deep min-h-12"
            >
              Copiază Ambele
            </button>
            <button
              onClick={onClose}
              className="flex-1 bg-surface border border-line-strong text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 min-h-12"
            >
              Închide
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
