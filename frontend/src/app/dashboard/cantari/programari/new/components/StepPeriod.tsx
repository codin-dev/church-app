'use client';

import { useMemo } from 'react';
import { SingingGroup } from '@/lib/api/singingGroups';

export interface DayConfig {
  dayOfWeek: number;
  services: string[];
}

const DAY_NAMES = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];

interface StepPeriodProps {
  title: string;
  setTitle: (v: string) => void;
  startDate: string;
  setStartDate: (v: string) => void;
  endDate: string;
  setEndDate: (v: string) => void;
  days: DayConfig[];
  setDays: (v: DayConfig[]) => void;
  groups: SingingGroup[];
  selectedGroupIds: number[];
  setSelectedGroupIds: (v: number[]) => void;
}

export default function StepPeriod({
  title, setTitle, startDate, setStartDate, endDate, setEndDate,
  days, setDays, groups, selectedGroupIds, setSelectedGroupIds,
}: StepPeriodProps) {
  const suggestedTitle = useMemo(() => {
    if (!startDate) return '';
    const d = new Date(startDate);
    const month = d.toLocaleDateString('ro-RO', { month: 'long' });
    const year = d.getFullYear();
    return `Cantari ${month.charAt(0).toUpperCase() + month.slice(1)} ${year}`;
  }, [startDate]);

  const toggleDay = (dayOfWeek: number) => {
    const exists = days.find((d) => d.dayOfWeek === dayOfWeek);
    if (exists) {
      setDays(days.filter((d) => d.dayOfWeek !== dayOfWeek));
    } else {
      const defaultServices = dayOfWeek === 0 ? ['Dimineata', 'Seara'] : [''];
      setDays([...days, { dayOfWeek, services: defaultServices }].sort((a, b) => a.dayOfWeek - b.dayOfWeek));
    }
  };

  const updateService = (dayOfWeek: number, idx: number, value: string) => {
    setDays(days.map((d) => d.dayOfWeek === dayOfWeek ? { ...d, services: d.services.map((s, i) => (i === idx ? value : s)) } : d));
  };

  const addService = (dayOfWeek: number) => {
    setDays(days.map((d) => d.dayOfWeek === dayOfWeek ? { ...d, services: [...d.services, ''] } : d));
  };

  const removeService = (dayOfWeek: number, idx: number) => {
    setDays(days.map((d) => d.dayOfWeek === dayOfWeek ? { ...d, services: d.services.filter((_, i) => i !== idx) } : d));
  };

  const handleStartDateChange = (newStartDate: string) => {
    setStartDate(newStartDate);
    if (newStartDate) {
      const [year, month] = newStartDate.split('-').map(Number);
      const lastDay = new Date(year, month, 0).getDate();
      setEndDate(`${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    }
  };

  const toggleGroup = (groupId: number) => {
    if (selectedGroupIds.includes(groupId)) {
      setSelectedGroupIds(selectedGroupIds.filter((id) => id !== groupId));
    } else {
      setSelectedGroupIds([...selectedGroupIds, groupId]);
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Perioada + zile</h2>

      {/* Title */}
      <div>
        <label htmlFor="components-title" className="block text-sm font-semibold text-slate-800 mb-1">Titlu</label>
        <input id="components-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={suggestedTitle || 'Titlu programare'}
          className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
        />
        {suggestedTitle && !title && (
          <button type="button" onClick={() => setTitle(suggestedTitle)} className="text-xs text-brand-ink mt-1 hover:underline">
            Foloseste: &quot;{suggestedTitle}&quot;
          </button>
        )}
      </div>

      {/* Date range */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="components-startDate" className="block text-sm font-semibold text-slate-800 mb-1">Data început</label>
          <input id="components-startDate" type="date" value={startDate} onChange={(e) => handleStartDateChange(e.target.value)}
            className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none" />
        </div>
        <div>
          <label htmlFor="components-endDate" className="block text-sm font-semibold text-slate-800 mb-1">Data sfârșit</label>
          <input id="components-endDate" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none" />
        </div>
      </div>

      {/* Day checkboxes */}
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-2">Zilele săptămânii</label>
        <div className="flex flex-wrap gap-3">
          {DAY_NAMES.map((name, i) => {
            const isSelected = days.some((d) => d.dayOfWeek === i);
            return (
              <button key={i} type="button" aria-pressed={isSelected} onClick={() => toggleDay(i)}
                className={`px-4 py-2 rounded-xl text-sm font-medium border transition ${isSelected ? 'choice-solid' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'} min-h-12`}>
                {name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Services per day */}
      {days.length > 0 && (
        <div className="space-y-4">
          <label htmlFor="components-service" className="block text-sm font-semibold text-slate-800">Servicii per zi</label>
          {days.map((day) => (
            <div key={day.dayOfWeek} className="bg-slate-50 p-4 rounded-lg">
              <div className="font-medium text-slate-800 mb-2">{DAY_NAMES[day.dayOfWeek]}</div>
              <div className="space-y-2">
                {day.services.map((service, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input id="components-service" type="text" value={service} onChange={(e) => updateService(day.dayOfWeek, idx, e.target.value)}
                      placeholder="Nume serviciu" className="flex-1 px-3 py-1.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none" />
                    {day.services.length > 1 && (
                      <button type="button" onClick={() => removeService(day.dayOfWeek, idx)} className="text-red-500 hover:text-red-700 text-sm px-2">Șterge</button>
                    )}
                  </div>
                ))}
                <button type="button" onClick={() => addService(day.dayOfWeek)} className="text-brand-ink hover:text-brand-deep text-sm font-medium">
                  + Adaugă serviciu
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Group selection */}
      <div>
        <label className="block text-sm font-semibold text-slate-800 mb-2">Trupe participante</label>
        {groups.length === 0 ? (
          <p className="text-sm text-slate-400 italic">Nu există trupe configurate.</p>
        ) : (
          <div className="space-y-2">
            {groups.map((group) => (
              <label key={group.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg cursor-pointer hover:bg-slate-100">
                <input type="checkbox" checked={selectedGroupIds.includes(group.id)} onChange={() => toggleGroup(group.id)} className="rounded text-brand-ink" />
                <div>
                  <span className="text-sm font-medium text-slate-900">{group.name}</span>
                  <span className="text-xs text-slate-500 ml-2">({group.members.length} membri)</span>
                </div>
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
