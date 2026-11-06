'use client';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Rules {
  noSameDay: boolean;
  varyService: boolean;
  maxFrequencyPerMonth: number | null;
}

// ─── Step 5: Rules ───────────────────────────────────────────────────────────

interface StepRulesProps {
  rules: Rules;
  setRules: (v: Rules) => void;
}

export default function StepRules({ rules, setRules }: StepRulesProps) {
  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Reguli</h2>
      <p className="text-sm text-slate-600">
        Configurează regulile de generare a programării.
      </p>

      <div className="space-y-4">
        {/* No same day (P1) */}
        <div className="flex items-center justify-between bg-slate-50 p-4 rounded-lg">
          <div>
            <div className="font-medium text-slate-800">Nu repeta în aceeași zi</div>
            <div className="text-sm text-slate-500">
              Aceeași persoană nu va fi programată și dimineața și seara în aceeași zi
            </div>
          </div>
          <input
            type="checkbox"
            checked={rules.noSameDay}
            onChange={(e) => setRules({ ...rules, noSameDay: e.target.checked })}
            className="w-5 h-5 text-brand-ink rounded focus:ring-focus cursor-pointer"
          />
        </div>

        {/* Vary service (P3) */}
        <div className="flex items-center justify-between bg-slate-50 p-4 rounded-lg">
          <div>
            <div className="font-medium text-slate-800">Variază serviciul</div>
            <div className="text-sm text-slate-500">
              Aceeași persoană nu va fi programată mereu la același tip de serviciu (ex: doar dimineața)
            </div>
          </div>
          <input
            type="checkbox"
            checked={rules.varyService}
            onChange={(e) => setRules({ ...rules, varyService: e.target.checked })}
            className="w-5 h-5 text-brand-ink rounded focus:ring-focus cursor-pointer"
          />
        </div>


        {/* Max frequency */}
        <div className="flex items-center justify-between bg-slate-50 p-4 rounded-lg">
          <div>
            <div className="font-medium text-slate-800">Frecvența maximă pe lună</div>
            <div className="text-sm text-slate-500">
              Limitează numărul de apariții pe lună (0 sau gol = fără limită)
            </div>
          </div>
          <input
            type="number"
            min={0}
            value={rules.maxFrequencyPerMonth ?? ''}
            onChange={(e) =>
              setRules({
                ...rules,
                maxFrequencyPerMonth: e.target.value ? parseInt(e.target.value) : null,
              })
            }
            placeholder="0"
            className="w-20 px-3 py-1.5 border border-slate-300 rounded-xl text-sm text-center focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
