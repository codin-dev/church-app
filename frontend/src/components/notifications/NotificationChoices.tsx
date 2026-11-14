'use client';

import { choicesAfterToggle, isNothing, type ChoiceKey, type NotificationChoices as Choices } from '@/lib/notificationChoices';

export const NOTIFICATION_SETTINGS_WHERE = 'Puteți schimba oricând din Profilul Meu → Notificări.';
const NO_PHONE = 'Nu aveți un număr de telefon în fișa de membru.';

const OPTIONS: { key: ChoiceKey; label: string; hint?: string }[] = [
  { key: 'email', label: 'Email' },
  { key: 'push', label: 'Notificări pe telefon', hint: 'Apar pe ecranul telefonului, ca un mesaj.' },
  { key: 'sms', label: 'SMS' },
  { key: 'none', label: 'Nu vreau să fiu anunțat' },
];

/** The channel choices as large tick boxes; shared by the profile section and the first-login question. */
export default function NotificationChoices({ value, onChange, hasPhone, disabled = false }: {
  value: Choices;
  onChange: (next: Choices) => void;
  hasPhone: boolean;
  disabled?: boolean;
}) {
  const checked = (key: ChoiceKey) => (key === 'none' ? isNothing(value) : value[key]);

  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="sr-only">Cum vreți să fiți anunțat</legend>
      {OPTIONS.map(option => {
        const blocked = option.key === 'sms' && !hasPhone;
        return (
          <label
            key={option.key}
            className={`flex min-h-14 cursor-pointer items-center gap-4 rounded-xl border border-line px-4 py-3 ${blocked ? 'opacity-60' : 'hover:bg-slate-50'}`}
          >
            <input
              type="checkbox"
              className="h-6 w-6 shrink-0 accent-brand"
              checked={checked(option.key) && !blocked}
              disabled={blocked}
              onChange={event => onChange(choicesAfterToggle(value, option.key, event.target.checked))}
            />
            <span className="flex flex-col">
              <span className="text-lg font-semibold text-slate-900">{option.label}</span>
              {(blocked ? NO_PHONE : option.hint) && <span className="text-sm text-slate-600">{blocked ? NO_PHONE : option.hint}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
