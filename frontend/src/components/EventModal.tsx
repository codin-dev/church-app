'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { Event, EventType, CreateEventRequest, eventApi } from '@/lib/eventApi';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { eventFormPayload } from '@/lib/eventFormPayload';

interface EventModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  event?: Event | null;
}

const EVENT_TYPE_OPTIONS: { value: EventType; label: string }[] = [
  { value: 'baptism', label: 'Botez' },
  { value: 'blessing', label: 'Binecuvântare Copii' },
  { value: 'wedding', label: 'Nuntă' },
  { value: 'ordination', label: 'Ordinare Slujitori' },
  { value: 'funeral', label: 'Înmormântare' },
];

export default function EventModal({ isOpen, onClose, onSuccess, event }: EventModalProps) {
  const leader = useLeaderWords();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Partial<CreateEventRequest>>({
    event_type: 'baptism',
    event_date: '',
    description: '',
    officiating_ministers: '',
  });

  useEffect(() => {
    if (event) {
      // Editing existing event
      setFormData({
        event_type: event.event_type,
        event_date: event.event_date?.split('T')[0] || '',
        description: event.description || '',
        baptism_names: event.baptism_names || '',
        baptism_count: event.baptism_count || undefined,
        blessing_parents_names: event.blessing_parents_names || '',
        blessing_child_name: event.blessing_child_name || '',
        blessing_child_birthdate: event.blessing_child_birthdate?.split('T')[0] || '',
        wedding_bride_name: event.wedding_bride_name || '',
        wedding_groom_name: event.wedding_groom_name || '',
        ordination_person_name: event.ordination_person_name || '',
        ordination_role: event.ordination_role || '',
        funeral_deceased_name: event.funeral_deceased_name || '',
        officiating_ministers: event.officiating_ministers || '',
      });
    } else {
      // Creating new event - reset form
      setFormData({
        event_type: 'baptism',
        event_date: '',
        description: '',
        officiating_ministers: '',
      });
    }
  }, [event, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const payload = eventFormPayload(formData);
      if (event) {
        // Update existing event
        await eventApi.update(event.id, payload);
      } else {
        // Create new event
        await eventApi.create(payload as CreateEventRequest);
      }
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Failed to save event:', error);
      notify.error('Eroare la salvarea evenimentului. Verificați câmpurile obligatorii.');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: keyof CreateEventRequest, value: string | number) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  if (!isOpen) return null;

  const eventType = formData.event_type || 'baptism';

  return (
    <Dialog onDismiss={onClose} protectChanges expanded busy={loading}>
      <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4">
          <h2 className="text-2xl font-bold text-slate-900">
            {event ? 'Editează Eveniment' : 'Adaugă Eveniment'}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Event Type */}
          <div>
            <label htmlFor="components-eventType" className="block text-sm font-semibold text-slate-800 mb-2">
              Tip Eveniment *
            </label>
            <select id="components-eventType"
              value={eventType}
              onChange={(e) => handleChange('event_type', e.target.value as EventType)}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              required
            >
              {EVENT_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {/* Event Date */}
          <div>
            <label htmlFor="components-event-date" className="block text-sm font-semibold text-slate-800 mb-2">
              Data Evenimentului *
            </label>
            <input id="components-event-date"
              type="date"
              value={formData.event_date}
              onChange={(e) => handleChange('event_date', e.target.value)}
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              required
            />
          </div>

          {/* Baptism Fields */}
          {eventType === 'baptism' && (
            <>
              <div>
                <label htmlFor="components-baptism-names" className="block text-sm font-semibold text-slate-800 mb-2">
                  Numele Celor Botezați *
                </label>
                <textarea id="components-baptism-names"
                  value={formData.baptism_names || ''}
                  onChange={(e) => handleChange('baptism_names', e.target.value)}
                  rows={3}
                  placeholder="Ex: Ion Florescu, Maria Ionescu"
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label htmlFor="components-baptism-count" className="block text-sm font-semibold text-slate-800 mb-2">
                  Număr Persoane Botezate *
                </label>
                <input id="components-baptism-count"
                  type="number"
                  min="1"
                  value={formData.baptism_count || ''}
                  onChange={(e) => handleChange('baptism_count', parseInt(e.target.value))}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
            </>
          )}

          {/* Blessing Fields */}
          {eventType === 'blessing' && (
            <>
              <div>
                <label htmlFor="components-blessing-parents-names" className="block text-sm font-semibold text-slate-800 mb-2">
                  Numele Părinților *
                </label>
                <input id="components-blessing-parents-names"
                  type="text"
                  value={formData.blessing_parents_names || ''}
                  onChange={(e) => handleChange('blessing_parents_names', e.target.value)}
                  placeholder="Ex: Ion și Maria Florescu"
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label htmlFor="components-blessing-child-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Numele Copilului *
                </label>
                <input id="components-blessing-child-name"
                  type="text"
                  value={formData.blessing_child_name || ''}
                  onChange={(e) => handleChange('blessing_child_name', e.target.value)}
                  placeholder="Ex: Teodora Florescu"
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label htmlFor="components-blessing-child-birthdate" className="block text-sm font-semibold text-slate-800 mb-2">
                  Data Nașterii Copilului *
                </label>
                <input id="components-blessing-child-birthdate"
                  type="date"
                  value={formData.blessing_child_birthdate || ''}
                  onChange={(e) => handleChange('blessing_child_birthdate', e.target.value)}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
            </>
          )}

          {/* Wedding Fields */}
          {eventType === 'wedding' && (
            <>
              <div>
                <label htmlFor="components-wedding-groom-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Numele Mirelui *
                </label>
                <input id="components-wedding-groom-name"
                  type="text"
                  value={formData.wedding_groom_name || ''}
                  onChange={(e) => handleChange('wedding_groom_name', e.target.value)}
                  placeholder="Ex: Ion Florescu"
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label htmlFor="components-wedding-bride-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Numele Miresei *
                </label>
                <input id="components-wedding-bride-name"
                  type="text"
                  value={formData.wedding_bride_name || ''}
                  onChange={(e) => handleChange('wedding_bride_name', e.target.value)}
                  placeholder="Ex: Maria Ionescu"
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
            </>
          )}

          {/* Ordination Fields */}
          {eventType === 'ordination' && (
            <>
              <div>
                <label htmlFor="components-ordination-person-name" className="block text-sm font-semibold text-slate-800 mb-2">
                  Numele Persoanei Ordinate *
                </label>
                <input id="components-ordination-person-name"
                  type="text"
                  value={formData.ordination_person_name || ''}
                  onChange={(e) => handleChange('ordination_person_name', e.target.value)}
                  placeholder="Ex: Ion Florescu"
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label htmlFor="components-ordination-role" className="block text-sm font-semibold text-slate-800 mb-2">
                  Rol / Funcție *
                </label>
                <input id="components-ordination-role"
                  type="text"
                  value={formData.ordination_role || ''}
                  onChange={(e) => handleChange('ordination_role', e.target.value)}
                  placeholder={`Ex: Diacon, Prezbiter, ${leader.title}`}
                  className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                  required
                />
              </div>
            </>
          )}

          {/* Funeral Fields */}
          {eventType === 'funeral' && (
            <div>
              <label htmlFor="components-funeral-deceased-name" className="block text-sm font-semibold text-slate-800 mb-2">
                Numele Celui Decedat *
              </label>
              <input id="components-funeral-deceased-name"
                type="text"
                value={formData.funeral_deceased_name || ''}
                onChange={(e) => handleChange('funeral_deceased_name', e.target.value)}
                placeholder="Ex: Ion Florescu"
                className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
                required
              />
            </div>
          )}

          {/* Common Fields */}
          <div>
            <label htmlFor="components-officiating-ministers" className="block text-sm font-semibold text-slate-800 mb-2">
              Slujitori Oficiatori
            </label>
            <input id="components-officiating-ministers"
              type="text"
              value={formData.officiating_ministers || ''}
              onChange={(e) => handleChange('officiating_ministers', e.target.value)}
              placeholder="Ex: Pr. Ion Florescu, Pr. Vasile Ionescu"
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="components-description" className="block text-sm font-semibold text-slate-800 mb-2">
              Descriere / Notițe
            </label>
            <textarea id="components-description"
              value={formData.description || ''}
              onChange={(e) => handleChange('description', e.target.value)}
              rows={3}
              placeholder="Detalii suplimentare despre eveniment..."
              className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
            />
          </div>

          {/* Actions */}
          <div data-actions className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              data-dismiss
              className="px-4 py-2 border border-slate-300 rounded-xl hover:bg-slate-50 transition min-h-12"
              disabled={loading}
            >
              Anulează
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep transition disabled:opacity-50 min-h-12"
              disabled={loading}
            >
              {loading ? 'Se salvează...' : event ? 'Actualizează' : 'Creează'}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
