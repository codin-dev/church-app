import type { RegistryEntryDto } from '@/lib/api/registry';
import RegistryEntryRow, { registryRowGrid, StartNumberRow } from './RegistryEntryRow';

interface RegistryEntryListProps {
  entries: RegistryEntryDto[];
  /** Shows the grey start-number row when above 1 and the list is not filtered. */
  startNumber: number | null;
  canCancel: (entry: RegistryEntryDto) => boolean;
  onCancel: (entry: RegistryEntryDto) => void;
  canEdit: (entry: RegistryEntryDto) => boolean;
  onEdit: (entry: RegistryEntryDto) => void;
  emptyText: string;
}

/** Newest first; the start-number row sits just below the oldest number given through the registry. */
export default function RegistryEntryList({
  entries, startNumber, canCancel, onCancel, canEdit, onEdit, emptyText,
}: RegistryEntryListProps) {
  const showStartRow = startNumber !== null && startNumber > 1;
  // Rows arrive by number, descending: everything before the first imported row came through the registry.
  const firstLegacy = entries.findIndex(e => e.isLegacyImport);
  const startRowAt = firstLegacy === -1 ? entries.length : firstLegacy;

  const rows = entries.map(e => (
    <RegistryEntryRow
      key={e.id}
      entry={e}
      onCancel={canCancel(e) ? () => onCancel(e) : null}
      onEdit={canEdit(e) ? () => onEdit(e) : null}
    />
  ));
  if (showStartRow) rows.splice(startRowAt, 0, <StartNumberRow key="start-number" startNumber={startNumber} />);

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
      <div className={`${registryRowGrid} hidden border-b border-line bg-slate-50 px-5 py-2 text-sm font-semibold text-ink-soft sm:grid`} aria-hidden="true">
        <span>Nr.</span><span>Data</span><span>Tip</span><span>Pentru ce</span><span />
      </div>
      {entries.length === 0 && !showStartRow
        ? <p className="p-5 text-base text-ink-soft">{emptyText}</p>
        : <ul>{rows}</ul>}
    </div>
  );
}
