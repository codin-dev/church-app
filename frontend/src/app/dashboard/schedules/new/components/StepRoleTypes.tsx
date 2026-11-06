'use client';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface RoleTypeConfig {
  id: number;
  name: string;
  countPerService: number;
  ministry_role_id: number | null;
}

// ─── Step 2: Role Types ──────────────────────────────────────────────────────

interface StepRoleTypesProps {
  roleTypes: RoleTypeConfig[];
  setRoleTypes: (v: RoleTypeConfig[]) => void;
  loading: boolean;
}

export default function StepRoleTypes({
  roleTypes,
  setRoleTypes,
  loading,
}: StepRoleTypesProps) {
  const updateCount = (id: number, count: number) => {
    setRoleTypes(
      roleTypes.map((rt) => (rt.id === id ? { ...rt, countPerService: count } : rt))
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Tipuri slujiri</h2>
      <p className="text-sm text-slate-600">
        Setează numărul de persoane pe serviciu pentru fiecare tip de slujire.
      </p>

      <div className="space-y-3">
        {roleTypes.map((rt) => (
          <div
            key={rt.id}
            className="flex items-center justify-between bg-slate-50 p-4 rounded-lg"
          >
            <span className="font-medium text-slate-800">{rt.name}</span>
            <div className="flex items-center gap-2">
              <label className="text-sm text-slate-500">Per serviciu:</label>
              <input
                type="number"
                min={0}
                value={rt.countPerService}
                onChange={(e) => updateCount(rt.id, parseInt(e.target.value) || 0)}
                className="w-20 px-3 py-1.5 border border-slate-300 rounded-xl text-sm text-center focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />
            </div>
          </div>
        ))}
      </div>

      {roleTypes.length === 0 && (
        <div className="text-center py-8 text-slate-500">
          Nu există tipuri de slujiri definite. Adăugați-le din setări.
        </div>
      )}
    </div>
  );
}
