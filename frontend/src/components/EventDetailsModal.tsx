'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { Event, EventType } from '@/lib/eventApi';

interface EventDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEdit?: () => void;
  event: Event | null;
}

const EVENT_TYPE_LABELS: Record<EventType, string> = {
  baptism: 'Botez',
  blessing: 'Binecuvântare Copii',
  wedding: 'Nuntă',
  ordination: 'Ordinare Slujitori',
  funeral: 'Înmormântare',
};

export default function EventDetailsModal({ isOpen, onClose, onEdit, event }: EventDetailsModalProps) {
  if (!isOpen || !event) return null;

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ro-RO', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  };

  const renderEventSpecificFields = () => {
    switch (event.event_type) {
      case 'baptism':
        return (
          <>
            <div className="bg-slate-50 p-4 rounded-lg">
              <h4 className="text-sm font-semibold text-slate-700 mb-2">Detalii Botez</h4>
              <div className="space-y-2">
                <div>
                  <span className="text-sm text-slate-600">Număr Persoane:</span>
                  <span className="ml-2 text-sm font-medium text-slate-900">
                    {event.baptism_count}
                  </span>
                </div>
                <div>
                  <span className="text-sm text-slate-600 block mb-1">Nume Botezați:</span>
                  <div className="text-sm text-slate-900 whitespace-pre-wrap">
                    {event.baptism_names}
                  </div>
                </div>
              </div>
            </div>
          </>
        );

      case 'blessing':
        return (
          <div className="bg-slate-50 p-4 rounded-lg">
            <h4 className="text-sm font-semibold text-slate-700 mb-2">Detalii Binecuvântare</h4>
            <div className="space-y-2">
              <div>
                <span className="text-sm text-slate-600">Părinți:</span>
                <span className="ml-2 text-sm font-medium text-slate-900">
                  {event.blessing_parents_names}
                </span>
              </div>
              <div>
                <span className="text-sm text-slate-600">Copil:</span>
                <span className="ml-2 text-sm font-medium text-slate-900">
                  {event.blessing_child_name}
                </span>
              </div>
              <div>
                <span className="text-sm text-slate-600">Data Nașterii:</span>
                <span className="ml-2 text-sm font-medium text-slate-900">
                  {event.blessing_child_birthdate && formatDate(event.blessing_child_birthdate)}
                </span>
              </div>
            </div>
          </div>
        );

      case 'wedding':
        return (
          <div className="bg-slate-50 p-4 rounded-lg">
            <h4 className="text-sm font-semibold text-slate-700 mb-2">Detalii Nuntă</h4>
            <div className="space-y-2">
              <div>
                <span className="text-sm text-slate-600">Mire:</span>
                <span className="ml-2 text-sm font-medium text-slate-900">
                  {event.wedding_groom_name}
                </span>
              </div>
              <div>
                <span className="text-sm text-slate-600">Mireasă:</span>
                <span className="ml-2 text-sm font-medium text-slate-900">
                  {event.wedding_bride_name}
                </span>
              </div>
            </div>
          </div>
        );

      case 'ordination':
        return (
          <div className="bg-slate-50 p-4 rounded-lg">
            <h4 className="text-sm font-semibold text-slate-700 mb-2">Detalii Ordinare</h4>
            <div className="space-y-2">
              <div>
                <span className="text-sm text-slate-600">Persoană:</span>
                <span className="ml-2 text-sm font-medium text-slate-900">
                  {event.ordination_person_name}
                </span>
              </div>
              <div>
                <span className="text-sm text-slate-600">Rol / Funcție:</span>
                <span className="ml-2 text-sm font-medium text-slate-900">
                  {event.ordination_role}
                </span>
              </div>
            </div>
          </div>
        );

      case 'funeral':
        return (
          <div className="bg-slate-50 p-4 rounded-lg">
            <h4 className="text-sm font-semibold text-slate-700 mb-2">Detalii Înmormântare</h4>
            <div>
              <span className="text-sm text-slate-600">Decedat:</span>
              <span className="ml-2 text-sm font-medium text-slate-900">
                {event.funeral_deceased_name}
              </span>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <Dialog onDismiss={onClose} expanded>
      <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4">
          <h2 className="text-2xl font-bold text-slate-900">Detalii Eveniment</h2>
        </div>

        <div className="p-6 space-y-6">
          {/* Event Type & Date */}
          <div className="flex items-center justify-between">
            <div>
              <span className="inline-block px-3 py-1 bg-brand-100 text-brand-ink rounded-full text-sm font-medium">
                {EVENT_TYPE_LABELS[event.event_type]}
              </span>
            </div>
            <div className="text-right">
              <div className="text-sm text-slate-600">Data Evenimentului</div>
              <div className="text-lg font-semibold text-slate-900">
                {formatDate(event.event_date)}
              </div>
            </div>
          </div>

          {/* Event-specific fields */}
          {renderEventSpecificFields()}

          {/* Officiating Ministers */}
          {event.officiating_ministers && (
            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-2">Slujitori Oficiatori</h4>
              <div className="text-sm text-slate-900">{event.officiating_ministers}</div>
            </div>
          )}

          {/* Description */}
          {event.description && (
            <div>
              <h4 className="text-sm font-semibold text-slate-700 mb-2">Descriere</h4>
              <div className="text-sm text-slate-900 whitespace-pre-wrap bg-slate-50 p-4 rounded-lg">
                {event.description}
              </div>
            </div>
          )}

          {/* Metadata */}
          <div className="border-t border-slate-200 pt-4">
            <div className="text-xs text-slate-500 space-y-1">
              <div>
                Creat la: {new Date(event.created_at).toLocaleString('ro-RO')}
              </div>
              {event.updated_at !== event.created_at && (
                <div>
                  Actualizat la: {new Date(event.updated_at).toLocaleString('ro-RO')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div data-actions className="sticky bottom-0 bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-3">
          <button
            data-dismiss
            className="px-4 py-2 border border-slate-300 rounded-xl hover:bg-white transition min-h-12"
          >
            Închide
          </button>
          {onEdit && <button
            onClick={onEdit}
            className="px-4 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep transition min-h-12"
          >
            Editează
          </button>}
        </div>
      </div>
    </Dialog>
  );
}
