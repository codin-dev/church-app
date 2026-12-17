'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import StatTile from '@/components/ui/StatTile';
import { eventApi, Event, EventType, EventStatistics } from '@/lib/eventApi';
import EventModal from '@/components/EventModal';
import EventDetailsModal from '@/components/EventDetailsModal';
import { ChartColumn, ClipboardList, Plus, type LucideIcon } from 'lucide-react';
import ListPageHeader, { listCardClass, primaryButtonClass } from '@/components/ui/ListPageHeader';
import { listFieldClass } from '@/components/ui/ListToolbar';
import EventsList from '@/components/events/EventsList';
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS } from '@/components/events/eventDisplay';

type EventsTab = EventType | 'all' | 'statistics';

export default function EventsPage() {
  const [activeTab, setActiveTab] = useState<EventsTab>('all');
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [statistics, setStatistics] = useState<EventStatistics | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);

  useEffect(() => {
    loadAvailableYears();
  }, []);

  useEffect(() => {
    reload();
  }, [activeTab, selectedYear]);

  const reload = () => (activeTab === 'statistics' ? loadStatistics() : loadEvents());

  const loadAvailableYears = async () => {
    try {
      const response = await eventApi.getAvailableYears();
      if (response.success && response.data) {
        const years = response.data;
        const currentYear = new Date().getFullYear();
        // Always include the current year in the dropdown so users can add events for this year
        const allYears = years.length > 0
          ? (years.includes(currentYear) ? years : [currentYear, ...years]).sort((a, b) => b - a)
          : [currentYear];
        setAvailableYears(allYears);
        // If the current selectedYear is not in available years, select the most recent one
        if (!allYears.includes(selectedYear)) {
          setSelectedYear(allYears[0]);
        }
      } else {
        setAvailableYears([new Date().getFullYear()]);
      }
    } catch (error) {
      console.error('Failed to load available years:', error);
      setAvailableYears([new Date().getFullYear()]);
    }
  };

  const loadEvents = async () => {
    setLoading(true);
    try {
      const filters = {
        year: selectedYear,
        eventType: activeTab !== 'all' && activeTab !== 'statistics' ? activeTab : undefined,
      };
      const response = await eventApi.getAll(filters);
      if (response.success && response.data) {
        setEvents(response.data);
      }
    } catch (error) {
      console.error('Failed to load events:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadStatistics = async () => {
    setLoading(true);
    try {
      const response = await eventApi.getStatistics(selectedYear);
      if (response.success && response.data) {
        setStatistics(response.data);
      }
    } catch (error) {
      console.error('Failed to load statistics:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (event: Event) => {
    if (!await confirmAction('Ștergi evenimentul?', 'Evenimentul va dispărea din calendar.', 'Șterge evenimentul', true)) {
      return;
    }

    try {
      const response = await eventApi.delete(event.id);
      if (response.success) {
        reload();
        setShowDetailsModal(false);
      }
    } catch (error) {
      console.error('Failed to delete event:', error);
      notify.error('Eroare la ștergerea evenimentului');
    }
  };

  const handleViewEvent = (event: Event) => {
    setSelectedEvent(event);
    setShowDetailsModal(true);
  };

  const handleCreateEvent = () => {
    setEditingEvent(null);
    setShowEventModal(true);
  };

  const handleEditEvent = (event: Event) => {
    setEditingEvent(event);
    setShowDetailsModal(false);
    setShowEventModal(true);
  };

  const tabs: { id: EventsTab; label: string; icon: LucideIcon }[] = [
    { id: 'all', label: 'Toate', icon: ClipboardList },
    ...Object.entries(EVENT_TYPE_LABELS).map(([type, label]) => ({
      id: type as EventType,
      label,
      icon: EVENT_TYPE_ICONS[type as EventType],
    })),
    { id: 'statistics', label: 'Statistici', icon: ChartColumn },
  ];

  const EmptyIcon = activeTab !== 'all' && activeTab !== 'statistics' ? EVENT_TYPE_ICONS[activeTab] : ClipboardList;

  return (
    <div>
      <ListPageHeader
        title="Evenimente"
        subtitle="Evidența evenimentelor bisericești"
        actions={
          <>
            <select
              aria-label="Anul"
              value={selectedYear}
              onChange={(e) => setSelectedYear(parseInt(e.target.value))}
              className={`${listFieldClass.replace("w-full ", "")} w-28 shrink-0`}
            >
              {availableYears.map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
            <button type="button" onClick={handleCreateEvent} className={primaryButtonClass}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              Adaugă eveniment
            </button>
          </>
        }
      />

      {/* Tabs — scroll sideways on phones */}
      <div className="-mx-4 mb-6 border-b border-line px-4 sm:mx-0 sm:px-0">
        <div className="flex gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-12 items-center gap-2 whitespace-nowrap px-4 transition ${
                activeTab === tab.id
                  ? 'border-b-2 border-brand text-brand-ink font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <tab.icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand"></div>
        </div>
      ) : activeTab === 'statistics' ? (
        <div className={listCardClass}>
          <h2 className="text-xl font-semibold text-slate-900 mb-6">Statistici {selectedYear}</h2>
          {statistics && (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
              {[
                { label: 'Botezuri', value: statistics.baptisms, icon: EVENT_TYPE_ICONS.baptism },
                { label: 'Binecuvântări', value: statistics.blessings, icon: EVENT_TYPE_ICONS.blessing },
                { label: 'Nunți', value: statistics.weddings, icon: EVENT_TYPE_ICONS.wedding },
                { label: 'Ordinări', value: statistics.ordinations, icon: EVENT_TYPE_ICONS.ordination },
                { label: 'Înmormântări', value: statistics.funerals, icon: EVENT_TYPE_ICONS.funeral },
                { label: 'Total', value: statistics.total, icon: ChartColumn },
              ].map((stat) => (
                <StatTile key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} />
              ))}
            </div>
          )}
        </div>
      ) : events.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm p-8 sm:p-12 text-center border border-line">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-ink">
            <EmptyIcon className="h-7 w-7" aria-hidden="true" />
          </div>
          <h3 className="text-xl font-semibold text-slate-900 mb-2">Niciun eveniment găsit</h3>
          <p className="text-slate-600">
            Nu există evenimente{' '}
            {activeTab !== 'all' ? `de tip "${EVENT_TYPE_LABELS[activeTab as EventType]}"` : ''}{' '}
            în anul {selectedYear}.
          </p>
        </div>
      ) : (
        <div className={listCardClass}>
          <EventsList events={events} onView={handleViewEvent} onEdit={handleEditEvent} onDelete={handleDelete} />
        </div>
      )}

      <EventDetailsModal
        isOpen={showDetailsModal}
        onClose={() => {
          setShowDetailsModal(false);
          setSelectedEvent(null);
        }}
        onEdit={() => handleEditEvent(selectedEvent!)}
        event={selectedEvent}
      />

      <EventModal
        isOpen={showEventModal}
        onClose={() => {
          setShowEventModal(false);
          setEditingEvent(null);
        }}
        onSuccess={reload}
        event={editingEvent}
      />
    </div>
  );
}
