import { Ban, Hash, ListOrdered } from 'lucide-react';
import StatTile from '@/components/ui/StatTile';
import type { RegistryYearDto } from '@/lib/api/registry';

/** Next number, numbers used this year, cancelled numbers. */
export default function RegistryStats({ year }: { year: RegistryYearDto }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-4">
      <StatTile label="Următorul număr" value={year.nextNumber} icon={Hash} />
      <StatTile label={`Folosite în ${year.year}`} value={year.usedCount} icon={ListOrdered} tone="bg-emerald-50 text-emerald-800" />
      <StatTile label="Anulate" value={year.cancelledCount} icon={Ban} tone="bg-red-50 text-red-700" />
    </div>
  );
}
