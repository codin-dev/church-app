'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { schedulesApi, ScheduleRoleType, ScheduleConfig } from '@/lib/api/schedules';
import { ministryRolesApi, MemberWithMinistryRole } from '@/lib/api/ministryRoles';
import { memberApi } from '@/lib/memberApi';

import StepPeriod, { DayConfig } from './components/StepPeriod';
import StepRoleTypes, { RoleTypeConfig } from './components/StepRoleTypes';
import StepPersonSelection, { PersonPool } from './components/StepPersonSelection';
import StepUnavailabilities from './components/StepUnavailabilities';
import StepRules, { Rules } from './components/StepRules';
import StepDistribution, { countTotalSlots, countAvailableSlots } from './components/StepDistribution';

const STEP_LABELS = [
  'Perioada + zile',
  'Tipuri slujiri',
  'Selectare persoane',
  'Indisponibilități',
  'Reguli',
  'Distribuție',
];

function ProgressBar({ currentStep }: { currentStep: number }) {
  const totalSteps = STEP_LABELS.length;
  const currentLabel = STEP_LABELS[currentStep - 1];

  return (
    <div className="mb-8">
      {/* Mobile: compact current step indicator */}
      <div className="sm:hidden">
        <div className="flex items-center gap-3 mb-2">
          <div className="flex gap-1.5">
            {STEP_LABELS.map((_, i) => {
              const step = i + 1;
              const isActive = step === currentStep;
              const isCompleted = step < currentStep;
              return (
                <div
                  key={step}
                  className={`h-2 rounded-full transition-all ${isActive ? 'w-6 bg-brand' : isCompleted ? 'w-2 bg-brand-300' : 'w-2 bg-slate-300'
                    }`}
                />
              );
            })}
          </div>
          <span className="text-xs text-slate-500">
            Pas {currentStep} din {totalSteps}
          </span>
        </div>
        <p className="text-sm font-semibold text-brand-ink">{currentLabel}</p>
      </div>

      {/* Desktop: full step bar */}
      <div className="hidden sm:block">
        <div className="flex items-center justify-between">
          {STEP_LABELS.map((label, i) => {
            const step = i + 1;
            const isActive = step === currentStep;
            const isCompleted = step < currentStep;
            return (
              <div key={step} className="flex flex-col items-center flex-1">
                <div className="flex items-center w-full">
                  {i > 0 && (
                    <div
                      className={`flex-1 h-0.5 ${isCompleted || isActive ? 'bg-brand' : 'bg-slate-300'
                        }`}
                    />
                  )}
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${isActive
                      ? 'bg-brand text-white'
                      : isCompleted
                        ? 'bg-brand text-white'
                        : 'bg-slate-300 text-slate-600'
                      }`}
                  >
                    {isCompleted ? '\u2713' : step}
                  </div>
                  {i < STEP_LABELS.length - 1 && (
                    <div
                      className={`flex-1 h-0.5 ${isCompleted ? 'bg-brand' : 'bg-slate-300'
                        }`}
                    />
                  )}
                </div>
                <span
                  className={`text-xs mt-1 text-center ${isActive ? 'text-brand-ink font-semibold' : 'text-slate-500'
                    }`}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function NewSchedulePage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand" /></div>}>
      <NewScheduleContent />
    </Suspense>
  );
}

function NewScheduleContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [step, setStep] = useState(1);
  const [templateLoaded, setTemplateLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [days, setDays] = useState<DayConfig[]>([
    { dayOfWeek: 0, services: ['Dimineata', 'Seara'] },
  ]);
  const [roleTypes, setRoleTypes] = useState<RoleTypeConfig[]>([]);
  const [loadingRoleTypes, setLoadingRoleTypes] = useState(false);
  const [personPool, setPersonPool] = useState<PersonPool>({});
  const [membersByRole, setMembersByRole] = useState<Record<number, MemberWithMinistryRole[]>>({});
  const [allMembers, setAllMembers] = useState<MemberWithMinistryRole[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [unavailabilities, setUnavailabilities] = useState<Record<number, Set<string>>>({});
  const [rules, setRules] = useState<Rules>({
    noSameDay: true,
    varyService: true,
    maxFrequencyPerMonth: null,
  });
  const [weights, setWeights] = useState<Record<string, number>>({});

  // Load template from existing schedule if ?from=ID is present
  useEffect(() => {
    const fromId = searchParams.get('from');
    if (!fromId || templateLoaded) return;
    setTemplateLoaded(true);

    schedulesApi.getById(parseInt(fromId)).then((res) => {
      if (!res.success || !res.data) return;
      const cfg = res.data.config;

      setDays(cfg.days.map((d) => ({ dayOfWeek: d.dayOfWeek, services: [...d.services] })));
      setRoleTypes(cfg.roleTypes.map((rt) => ({ ...rt, ministry_role_id: null })));
      setPersonPool({ ...cfg.personPool });
      // Migrate legacy rules (old schedules have noConsecutive instead of noSameDay/varyService)
      const r = cfg.rules as any;
      if ('noConsecutive' in r && !('noSameDay' in r)) {
        setRules({
          noSameDay: r.noConsecutive,
          varyService: true,
          maxFrequencyPerMonth: r.maxFrequencyPerMonth ?? null,
        });
      } else {
        setRules({ ...cfg.rules });
      }
      if (cfg.weights) setWeights({ ...cfg.weights });

      // Load role types with ministry_role_id from API to fill in what config doesn't store
      schedulesApi.getRoleTypes().then((rtRes) => {
        if (rtRes.success && rtRes.data) {
          setRoleTypes(cfg.roleTypes.map((rt) => {
            const full = rtRes.data!.find((r) => r.id === rt.id);
            return { ...rt, ministry_role_id: full?.ministry_role_id ?? null };
          }));
        }
      });
    });
  }, [searchParams, templateLoaded]);

  // Load role types when entering step 2
  useEffect(() => {
    if (step === 2 && roleTypes.length === 0) {
      loadRoleTypes();
    }
  }, [step]);

  // Load members when entering step 3
  useEffect(() => {
    if (step === 3) {
      loadMembers();
    }
  }, [step]);

  // Load unavailabilities when entering step 4
  useEffect(() => {
    if (step === 4) {
      loadUnavailabilities();
    }
  }, [step]);

  const loadRoleTypes = async () => {
    setLoadingRoleTypes(true);
    try {
      const response = await schedulesApi.getRoleTypes();
      if (response.success && response.data) {
        setRoleTypes(
          response.data.map((rt: ScheduleRoleType) => ({
            id: rt.id,
            name: rt.name,
            countPerService: rt.default_count,
            ministry_role_id: rt.ministry_role_id,
          }))
        );
      }
    } catch (err) {
      console.error('Failed to load role types:', err);
    } finally {
      setLoadingRoleTypes(false);
    }
  };

  const loadMembers = async () => {
    setLoadingMembers(true);
    try {
      // Load members for each role type that has a ministry_role_id
      const promises = roleTypes
        .filter((rt) => rt.ministry_role_id !== null)
        .map(async (rt) => {
          const response = await ministryRolesApi.getMembersByRole(rt.ministry_role_id!);
          return { roleTypeId: rt.id, members: response.success ? response.data || [] : [] };
        });

      const results = await Promise.all(promises);
      const newMembersByRole: Record<number, MemberWithMinistryRole[]> = {};
      for (const { roleTypeId, members } of results) {
        newMembersByRole[roleTypeId] = members;
      }
      setMembersByRole(newMembersByRole);

      // Pre-select role members if personPool is empty for that role type
      const newPool = { ...personPool };
      let poolChanged = false;
      for (const { roleTypeId, members } of results) {
        const key = String(roleTypeId);
        if (!newPool[key] || newPool[key].length === 0) {
          if (members.length > 0) {
            newPool[key] = members.map((m) => m.id);
            poolChanged = true;
          }
        }
      }
      if (poolChanged) {
        setPersonPool(newPool);
      }

      // Load all male, registered, active members
      const allResponse = await memberApi.getAll({
        limit: 500,
        memberStatus: 'active',
        gender: 'M',
        isRegistered: true,
      });
      if (allResponse.success && allResponse.data) {
        setAllMembers(
          allResponse.data.members.map((m) => ({
            id: m.id,
            first_name: m.first_name,
            last_name: m.last_name,
            full_name: m.full_name,
          }))
        );
      }
    } catch (err) {
      console.error('Failed to load members:', err);
    } finally {
      setLoadingMembers(false);
    }
  };

  const loadUnavailabilities = async () => {
    if (!startDate || !endDate) return;

    // Collect all selected member IDs
    const allMemberIds = new Set<number>();
    for (const ids of Object.values(personPool)) {
      for (const id of ids) allMemberIds.add(id);
    }
    if (allMemberIds.size === 0) return;

    try {
      const response = await schedulesApi.getUnavailabilities(
        Array.from(allMemberIds),
        startDate,
        endDate
      );
      if (response.success && response.data) {
        const newUnavail: Record<number, Set<string>> = {};
        for (const item of response.data) {
          if (!newUnavail[item.member_id]) {
            newUnavail[item.member_id] = new Set();
          }
          // Key format: "date|service" for service-specific, "date|" for whole-day
          const dateStr = item.unavailable_date.slice(0, 10);
          const key = `${dateStr}|${item.service_label ?? ''}`;
          newUnavail[item.member_id].add(key);
        }
        setUnavailabilities(newUnavail);
      }
    } catch (err) {
      console.error('Failed to load unavailabilities:', err);
    }
  };

  const canProceed = (): boolean => {
    switch (step) {
      case 1:
        return !!(startDate && endDate && days.length > 0 && days.every((d) => d.services.some((s) => s.trim())));
      case 2:
        return roleTypes.some((rt) => rt.countPerService > 0);
      case 3:
        return Object.values(personPool).some((ids) => ids.length > 0);
      case 4:
        return true;
      case 5:
        return true;
      case 6:
        return true;
      default:
        return false;
    }
  };

  const handleGenerate = async () => {
    setSubmitting(true);
    setError(null);

    try {
      // Build config
      const config: ScheduleConfig = {
        days: days.map((d) => ({
          dayOfWeek: d.dayOfWeek,
          services: d.services.filter((s) => s.trim()),
        })),
        roleTypes: roleTypes
          .filter((rt) => rt.countPerService > 0)
          .map((rt) => ({
            id: rt.id,
            name: rt.name,
            countPerService: rt.countPerService,
          })),
        rules: {
          noSameDay: rules.noSameDay,
          varyService: rules.varyService,
          maxFrequencyPerMonth: rules.maxFrequencyPerMonth || null,
        },
        personPool,
        weights: (() => {
          const allIds = new Set<number>();
          for (const ids of Object.values(personPool)) {
            for (const id of ids) allIds.add(id);
          }
          const result: Record<string, number> = {};
          for (const id of allIds) {
            result[String(id)] = weights[String(id)] ?? 100;
          }
          return result;
        })(),
      };

      const finalTitle = title || `Programare ${new Date(startDate).toLocaleDateString('ro-RO', { month: 'long', year: 'numeric' })}`;

      // Create schedule
      const createResponse = await schedulesApi.create({
        title: finalTitle,
        start_date: startDate,
        end_date: endDate,
        config,
      });

      if (!createResponse.success || !createResponse.data) {
        throw new Error('Programarea nu a putut fi creată.');
      }

      const scheduleId = createResponse.data.id;

      // Generate slots
      const generateResponse = await schedulesApi.generate(scheduleId);
      if (!generateResponse.success) {
        // Schedule was created but generation failed - still redirect
        console.error('Generation failed, redirecting anyway');
      }

      router.push(`/dashboard/schedules/${scheduleId}`);
    } catch (err) {
      console.error('Failed to generate schedule:', err);
      setError('A apărut o eroare la generarea programării. Încercați din nou.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink tracking-tight">Programare nouă</h1>
        <p className="text-slate-600 mt-1">Creează o nouă programare pas cu pas</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm p-4 sm:p-6 border border-line">
        <ProgressBar currentStep={step} />

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* Step content */}
        {step === 1 && (
          <StepPeriod
            title={title}
            setTitle={setTitle}
            startDate={startDate}
            setStartDate={setStartDate}
            endDate={endDate}
            setEndDate={setEndDate}
            days={days}
            setDays={setDays}
          />
        )}
        {step === 2 && (
          <StepRoleTypes
            roleTypes={roleTypes}
            setRoleTypes={setRoleTypes}
            loading={loadingRoleTypes}
          />
        )}
        {step === 3 && (
          <StepPersonSelection
            roleTypes={roleTypes}
            personPool={personPool}
            setPersonPool={setPersonPool}
            membersByRole={membersByRole}
            allMembers={allMembers}
            loadingMembers={loadingMembers}
          />
        )}
        {step === 4 && (
          <StepUnavailabilities
            roleTypes={roleTypes}
            personPool={personPool}
            membersByRole={membersByRole}
            allMembers={allMembers}
            startDate={startDate}
            endDate={endDate}
            days={days}
            unavailabilities={unavailabilities}
            setUnavailabilities={setUnavailabilities}
          />
        )}
        {step === 5 && <StepRules rules={rules} setRules={setRules} />}
        {step === 6 && (
          <StepDistribution
            roleTypes={roleTypes}
            personPool={personPool}
            memberNames={Object.fromEntries(
              [...Object.values(membersByRole).flat(), ...allMembers].map((m) => [m.id, m.full_name])
            )}
            unavailabilities={unavailabilities}
            startDate={startDate}
            endDate={endDate}
            days={days}
            weights={weights}
            setWeights={setWeights}
          />
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t">
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="px-6 py-2 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-50 transition min-h-12"
              >
                Înapoi
              </button>
            )}
            {step === 1 && (
              <button
                type="button"
                onClick={() => router.back()}
                className="px-6 py-2 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-50 transition min-h-12"
              >
                Anulează
              </button>
            )}
          </div>

          <div>
            {step < 6 ? (
              <button
                type="button"
                onClick={() => setStep(step + 1)}
                disabled={!canProceed()}
                className="px-6 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:bg-brand-300 transition min-h-12"
              >
                Următorul
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGenerate}
                disabled={submitting || !canProceed()}
                className="px-6 py-2 bg-brand text-white rounded-xl hover:bg-brand-deep disabled:bg-brand-300 transition min-h-12"
              >
                {submitting ? 'Se generează...' : 'Generează'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
