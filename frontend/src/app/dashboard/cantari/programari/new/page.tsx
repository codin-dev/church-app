'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { singingGroupsApi, SingingGroup, SingingGroupScheduleConfig } from '@/lib/api/singingGroups';
import { schedulesApi } from '@/lib/api/schedules';
import StepPeriod, { DayConfig } from './components/StepPeriod';
import StepRules from './components/StepRules';
import StepUnavailabilities from './components/StepUnavailabilities';
import StepPreview from './components/StepPreview';

const STEPS = ['Perioada', 'Reguli', 'Indisponibilități', 'Previzualizare'];

export default function NewSingingGroupSchedulePage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [groups, setGroups] = useState<SingingGroup[]>([]);

  // Step 1 state
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [days, setDays] = useState<DayConfig[]>([{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);

  // Step 2 state
  const [varyService, setVaryService] = useState(true);

  // Step 3 state
  const [unavailabilities, setUnavailabilities] = useState<Record<number, Set<string>>>({});

  // Schedule tracking
  const [scheduleId, setScheduleId] = useState<number | null>(null);

  useEffect(() => {
    loadGroups();
  }, []);

  // Load existing unavailabilities when groups/dates are ready
  useEffect(() => {
    if (groups.length === 0 || !startDate || !endDate || selectedGroupIds.length === 0) return;
    const allMemberIds = [...new Set(
      groups.filter(g => selectedGroupIds.includes(g.id))
        .flatMap(g => g.members.map(m => m.member_id))
    )];
    if (allMemberIds.length === 0) return;

    schedulesApi.getUnavailabilities(allMemberIds, startDate, endDate).then(res => {
      if (res.success && res.data) {
        const unavailMap: Record<number, Set<string>> = {};
        for (const item of res.data) {
          if (!unavailMap[item.member_id]) unavailMap[item.member_id] = new Set();
          const dateStr = item.unavailable_date.slice(0, 10);
          unavailMap[item.member_id].add(`${dateStr}|${item.service_label ?? ''}`);
        }
        setUnavailabilities(unavailMap);
      }
    });
  }, [groups, selectedGroupIds, startDate, endDate]);

  const loadGroups = async () => {
    try {
      const response = await singingGroupsApi.listGroups();
      if (response.success && response.data) {
        setGroups(response.data);
        setSelectedGroupIds(response.data.map((g) => g.id));
      }
    } catch (error) {
      console.error('Failed to load groups:', error);
    }
  };

  const config: SingingGroupScheduleConfig = {
    days,
    rules: { varyService },
    selectedGroupIds,
  };

  const canProceed = () => {
    if (step === 0) return startDate && endDate && days.length > 0 && selectedGroupIds.length > 0;
    return true;
  };

  return (
    <div>
      <div className="mb-6">
        <button onClick={() => router.push('/dashboard/cantari/programari')} className="text-sm text-slate-500 hover:text-slate-700">
          &larr; Înapoi la programări
        </button>
        <h1 className="font-display text-2xl font-semibold text-ink mt-2 tracking-tight">Programare nouă - Cântări</h1>
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-8">
        {STEPS.map((label, i) => (
          <div key={i} aria-current={i === step ? "step" : undefined} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
              i === step ? 'choice-solid' : i < step ? 'bg-green-100 text-green-800' : 'bg-slate-200 text-slate-500'
            }`}>
              {i < step ? '✓' : i + 1}
            </div>
            <span className={`text-sm hidden sm:inline ${i === step ? 'text-slate-900 font-medium' : 'text-slate-500'}`}>{label}</span>
            {i < STEPS.length - 1 && <div className="w-3 sm:w-8 h-px bg-slate-300" />}
          </div>
        ))}
      </div>

      {/* Step content */}
      <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
        {step === 0 && (
          <StepPeriod
            title={title} setTitle={setTitle}
            startDate={startDate} setStartDate={setStartDate}
            endDate={endDate} setEndDate={setEndDate}
            days={days} setDays={setDays}
            groups={groups}
            selectedGroupIds={selectedGroupIds} setSelectedGroupIds={setSelectedGroupIds}
          />
        )}
        {step === 1 && <StepRules varyService={varyService} setVaryService={setVaryService} />}
        {step === 2 && (
          <StepUnavailabilities
            groups={groups}
            selectedGroupIds={selectedGroupIds}
            startDate={startDate}
            endDate={endDate}
            days={days}
            unavailabilities={unavailabilities}
            setUnavailabilities={setUnavailabilities}
          />
        )}
        {step === 3 && (
          <StepPreview
            scheduleId={scheduleId}
            title={title}
            startDate={startDate}
            endDate={endDate}
            config={config}
            onScheduleCreated={(id) => setScheduleId(id)}
          />
        )}
      </div>

      {/* Navigation */}
      <div className="flex justify-between mt-6">
        <button
          onClick={() => setStep(step - 1)}
          disabled={step === 0}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50 min-h-12"
        >
          Înapoi
        </button>
        {step < STEPS.length - 1 ? (
          <button
            onClick={() => setStep(step + 1)}
            disabled={!canProceed()}
            className="px-4 py-2 text-sm font-medium text-white bg-brand rounded-xl hover:bg-brand-deep disabled:opacity-50 min-h-12"
          >
            Următorul
          </button>
        ) : scheduleId ? (
          <button
            onClick={() => router.push(`/dashboard/cantari/programari/${scheduleId}`)}
            className="px-4 py-2 text-sm font-medium text-white bg-brand rounded-xl hover:bg-brand-deep min-h-12"
          >
            Deschide programarea
          </button>
        ) : null}
      </div>
    </div>
  );
}
