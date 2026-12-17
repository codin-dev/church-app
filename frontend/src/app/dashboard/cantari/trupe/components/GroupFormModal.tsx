import { Dialog } from '@/components/feedback/Dialog';
import { useState, useEffect } from 'react';
import { SingingGroup } from '@/lib/api/singingGroups';

interface GroupFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: { name: string; description: string }) => void;
  group?: SingingGroup | null;
}

export default function GroupFormModal({ isOpen, onClose, onSave, group }: GroupFormModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (isOpen) {
      setName(group?.name || '');
      setDescription(group?.description || '');
    }
  }, [isOpen, group]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ name: name.trim(), description: description.trim() });
  };

  return (
    <Dialog onDismiss={onClose} protectChanges>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4">
        <form onSubmit={handleSubmit}>
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-lg font-semibold text-slate-900">
              {group ? 'Editează Trupa' : 'Adaugă Trupă'}
            </h2>
          </div>

          <div className="px-6 py-4 space-y-4">
            <div>
              <label htmlFor="components-name" className="block text-sm font-semibold text-slate-800 mb-1">
                Nume <span className="text-red-500">*</span>
              </label>
              <input id="components-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-3 text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-brand outline-none focus:outline-none"
                placeholder="Numele trupei"
                required
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="components-description" className="block text-sm font-semibold text-slate-800 mb-1">
                Descriere
              </label>
              <textarea id="components-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-3 text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:border-brand outline-none resize-none focus:outline-none"
                placeholder="Descriere opțională"
                rows={3}
              />
            </div>
          </div>

          <div data-actions className="px-6 py-4 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              data-dismiss
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 min-h-12"
            >
              Anulează
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-brand rounded-xl hover:bg-brand-deep min-h-12"
            >
              Salvează
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
