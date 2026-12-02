'use client';

import { useState } from 'react';
import { getPhoneValidationError } from '@/lib/phoneValidator';
import TextField from './TextField';
import { gridClass } from './fieldStyles';
import type { SectionProps } from './types';

/** Email and phone, both optional */
export default function ContactSection({ form, onChange, idPrefix }: SectionProps) {
  const [phoneError, setPhoneError] = useState<string | null>(null);
  return (
    <div className={gridClass}>
      <TextField id={`${idPrefix}-email`} label="Email" type="email" value={form.email}
        onChange={email => onChange({ email })} placeholder="exemplu@email.com"
        hint="Opțional - lasă necompletat dacă nu există" />
      <TextField id={`${idPrefix}-phone`} label="Telefon" type="tel" value={form.phone_number}
        onChange={phone_number => { setPhoneError(null); onChange({ phone_number }); }}
        onBlur={() => setPhoneError(form.phone_number ? getPhoneValidationError(form.phone_number) : null)}
        placeholder="+40712345678" hint="Format internațional: +40XXXXXXXXX" error={phoneError} />
    </div>
  );
}
