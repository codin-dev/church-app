'use client';

interface StepRulesProps {
  varyService: boolean;
  setVaryService: (v: boolean) => void;
}

export default function StepRules({ varyService, setVaryService }: StepRulesProps) {
  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Reguli de generare</h2>

      <div className="space-y-4">
        <label className="flex items-start gap-3 p-4 bg-slate-50 rounded-lg cursor-pointer hover:bg-slate-100">
          <input
            type="checkbox"
            checked={varyService}
            onChange={(e) => setVaryService(e.target.checked)}
            className="rounded text-brand-ink mt-0.5"
          />
          <div>
            <span className="text-sm font-medium text-slate-900">Variere serviciu</span>
            <p className="text-xs text-slate-500 mt-1">
              Alternează trupele între dimineață și seară. Evită ca aceeași trupă să fie mereu pe același serviciu.
            </p>
          </div>
        </label>
      </div>
    </div>
  );
}
