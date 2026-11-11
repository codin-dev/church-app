'use client';

import { useState } from 'react';
import ServantTypeCard from '@/components/servant-types/ServantTypeCard';
import { friendlyError } from '@/lib/setupSteps';
import { servantTypesApi, type ServantType, type ServantTypeInput } from '@/lib/api/servantTypes';

type ServantTypesEditorProps = {
  types: ServantType[];
  canManageLeaders: boolean;
  roleName: string | null;
  onChanged: () => Promise<void>;
};

/** The types the template added, editable with the same cards as in Settings. Closed until asked for. */
export default function ServantTypesEditor({ types, canManageLeaders, roleName, onChanged }: ServantTypesEditorProps) {
  const [errors, setErrors] = useState<Record<number, string>>({});

  async function save(type: ServantType, input: ServantTypeInput) {
    setErrors(previous => ({ ...previous, [type.id]: '' }));
    try {
      const response = await servantTypesApi.update(type.id, input);
      if (!response.success) throw new Error(response.message);
      await onChanged();
    } catch (error) {
      setErrors(previous => ({ ...previous, [type.id]: friendlyError(error, 'Tipul nu a putut fi salvat.') }));
    }
  }

  if (types.length === 0) return null;
  return (
    <details className="rounded-2xl border border-stone-200 p-4">
      <summary className="min-h-12 cursor-pointer py-2 text-lg font-semibold text-stone-900">Vrei să schimbi tipurile de slujitori?</summary>
      <p className="mb-4 text-base text-stone-600">Poți redenumi un tip sau schimba ce îngăduie. Fiecare tip se salvează cu butonul lui.</p>
      <div className="space-y-4">
        {types.map(type => (
          <ServantTypeCard key={type.id} type={type} canManageLeaders={canManageLeaders} roleName={roleName} showRequiresMale={false} error={errors[type.id]} onSave={input => save(type, input)} />
        ))}
      </div>
    </details>
  );
}
