'use client';

import TextField from './TextField';
import type { SectionProps } from './types';
import type { MemberForm } from '@/lib/memberForm';

const FIELDS: { field: keyof MemberForm; label: string; id: string; type?: string; wide?: boolean }[] = [
  { field: 'address_city', label: 'Oraș', id: 'city', wide: true },
  { field: 'address_street', label: 'Stradă', id: 'street', wide: true },
  { field: 'address_street_no', label: 'Număr', id: 'street-no' },
  { field: 'address_block_no', label: 'Bloc', id: 'block-no' },
  { field: 'address_stairway', label: 'Scară', id: 'stairway' },
  { field: 'address_floor', label: 'Etaj', id: 'floor', type: 'number' },
  { field: 'address_appartment_no', label: 'Apartament', id: 'appartment-no', type: 'number' },
];

/** The postal address, all optional */
export default function AddressSection({ form, onChange, idPrefix }: SectionProps) {
  return (
    <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
      {FIELDS.map(({ field, label, id, type, wide }) => (
        <div key={field} className={wide ? 'col-span-2' : ''}>
          <TextField id={`${idPrefix}-${id}`} label={label} type={type} value={String(form[field])}
            onChange={value => onChange({ [field]: value } as Partial<MemberForm>)} />
        </div>
      ))}
    </div>
  );
}
