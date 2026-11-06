'use client';

import type { ProjectVisibility } from '@/lib/api/projects';
import { VISIBILITY_OPTIONS } from './visibility';

type Props = {
  value: ProjectVisibility;
  onChange: (value: ProjectVisibility) => void;
  disabled?: boolean;
};

/** Real radio inputs styled as a three-part segment. */
export default function VisibilitySwitch({ value, onChange, disabled }: Props) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="sr-only">Vizibilitatea proiectului</legend>
      <div className="inline-flex flex-wrap overflow-hidden rounded-xl border border-line bg-white">
        {VISIBILITY_OPTIONS.map(option => (
          <label
            key={option.value}
            title={option.hint}
            className="relative flex min-h-12 cursor-pointer items-center px-5 text-sm font-semibold text-ink-soft has-[:checked]:bg-brand has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand has-[:focus-visible]:ring-offset-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
          >
            <input
              type="radio"
              name="visibility"
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
