'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ModulesSection from '@/components/settings/ModulesSection';
import { refreshChurchIdentity } from '@/hooks/useChurchIdentity';
import { servantTypesApi, type ServantType } from '@/lib/api/servantTypes';
import { MODULE_KEYS, type ModuleKey } from '@/lib/modules';
import { setupAdminApi } from '@/lib/setupAdminApi';
import LeaderForm from './LeaderForm';
import ServantTypesEditor from './ServantTypesEditor';
import SetupShell from './SetupShell';
import StepAlert from './StepAlert';
import TemplateChoice from './TemplateChoice';
import type { StepProps } from './stepTypes';
import { useStepRunner } from './useStepRunner';

const LEADER_UNSAVED = 'Ai început să completezi conducătorul, dar nu l-ai adăugat. Apasă butonul de adăugare sau șterge ce ai scris. Dacă vrei să mergi mai departe fără el, apasă Continuă încă o dată.';

/** Template, servant types, the optional leader and the modules (saved with Continue). */
export default function ServantsStep({ steps, onNavigate, settings, reloadSettings, preview }: StepProps) {
  const { busy, error, setError, run, advance } = useStepRunner('servants', onNavigate);
  const [types, setTypes] = useState<ServantType[]>([]);
  const [canManageLeaders, setCanManageLeaders] = useState(false);
  const [roleName, setRoleName] = useState<string | null>(null);
  const [selected, setSelected] = useState('');
  const [applied, setApplied] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [leaderNote, setLeaderNote] = useState('');
  const modules = useRef<ModuleKey[] | null>(null);
  const leaderDirty = useRef(false);
  const warned = useRef(false);

  const loadTypes = useCallback(async () => {
    try {
      const [list, access] = await Promise.all([servantTypesApi.list(), servantTypesApi.access()]);
      setTypes(list);
      setCanManageLeaders(access.canManageLeaders);
      setRoleName(access.leaderRoleName);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => { void loadTypes(); }, [loadTypes]);

  const leading = types.find(type => type.leadsChurch);
  const hasLeader = (leading?.memberCount ?? 0) > 0;
  // After a reload the template is known from the step (done) or from the types it added
  const hasTemplate = applied !== '' || types.length > 0 || steps.servants === 'done';

  function apply() {
    void run(async () => {
      const result = await setupAdminApi.applyTemplate(selected);
      if (!result.ok) {
        setError(result.message || 'Șablonul nu a putut fi aplicat. Încearcă din nou.');
        return;
      }
      setApplied(selected);
      refreshChurchIdentity();
      await Promise.all([loadTypes(), reloadSettings()]);
    });
  }

  function onContinue() {
    void run(async () => {
      if (!hasTemplate) {
        setError('Alege un șablon înainte de a continua.');
        return;
      }
      if (leaderDirty.current && !warned.current) {
        warned.current = true;
        setError(LEADER_UNSAVED);
        return;
      }
      if (modules.current) {
        const value = JSON.stringify(MODULE_KEYS.filter(key => modules.current!.includes(key)));
        const saved = await setupAdminApi.putSettings({ disabled_modules: value });
        if (!saved.ok) {
          setError(saved.message || 'Modulele nu au putut fi salvate. Încearcă din nou.');
          return;
        }
        refreshChurchIdentity();
      }
      await advance('done');
    });
  }

  return (
    <SetupShell step="servants" steps={steps} onContinue={onContinue} onBack={() => void onNavigate('back')} busy={busy} preview={preview}>
      <div className="space-y-6">
        <StepAlert message={error} />
        {loadFailed && <StepAlert message="Tipurile de slujitori nu au putut fi citite. Reîncarcă pagina dacă lipsesc." tone="warn" />}
        <TemplateChoice selected={selected} applied={applied} hasContent={types.length > 0 || steps.servants === 'done'} busy={busy} onSelect={setSelected} onApply={apply} />
        <ServantTypesEditor types={types} canManageLeaders={canManageLeaders} roleName={roleName} onChanged={loadTypes} />
        {leaderNote ? (
          <StepAlert tone="ok" message={leaderNote} />
        ) : leading && hasLeader ? (
          <p className="text-base text-stone-700">Conducătorul bisericii a fost deja adăugat. Poți vedea sau schimba slujitorii din lista de slujitori, după configurare.</p>
        ) : leading ? (
          <LeaderForm leading={leading} roleName={roleName} onDirty={dirty => { leaderDirty.current = dirty; }} onAdded={text => { setLeaderNote(text); void loadTypes(); }} />
        ) : hasTemplate && (
          <p className="text-base text-stone-600">Șablonul ales nu are o poziție care conduce biserica, așa că nu putem adăuga acum conducătorul. O poți adăuga mai târziu din Setări, la Tipuri de slujitori.</p>
        )}
        <ModulesSection stored={settings?.disabled_modules} onChange={list => { modules.current = list; }} />
      </div>
    </SetupShell>
  );
}
