'use client';

import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useRegistry } from '@/hooks/useRegistry';
import { registryApi, type RegistryEntryDto } from '@/lib/api/registry';
import CancelEntryDialog from '@/components/registry/CancelEntryDialog';
import ClosedYearBanner from '@/components/registry/ClosedYearBanner';
import CloseYearButton from '@/components/registry/CloseYearButton';
import EditEntryDialog from '@/components/registry/EditEntryDialog';
import RegistryEntryList from '@/components/registry/RegistryEntryList';
import RegistryStats from '@/components/registry/RegistryStats';
import RegistryToolbar from '@/components/registry/RegistryToolbar';
import RegistryYearPicker from '@/components/registry/RegistryYearPicker';
import StartNumberBanner from '@/components/registry/StartNumberBanner';
import TakeNumberForm from '@/components/registry/TakeNumberForm';
import TakenNumberCard from '@/components/registry/TakenNumberCard';

export default function RegistryPage() {
  const { user, hasPermission } = useAuth();
  const canView = hasPermission('view_document_registry');
  const canTake = hasPermission('take_registry_numbers');
  const canManage = hasPermission('manage_document_registry');
  const mayCancel = hasPermission('cancel_registry_numbers');
  const registry = useRegistry(canView);
  const { yearInfo } = registry;
  const [formOpen, setFormOpen] = useState(false);
  const [taken, setTaken] = useState<RegistryEntryDto | null>(null);
  const [cancelling, setCancelling] = useState<RegistryEntryDto | null>(null);
  const [editing, setEditing] = useState<RegistryEntryDto | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  if (!canView) {
    return (
      <div className="py-12 text-center">
        <h1 className="mb-4 font-display text-2xl font-semibold text-ink">Acces Interzis</h1>
        <p className="text-slate-600">Nu aveți permisiunea de a vedea registrul.</p>
      </div>
    );
  }

  const closed = !!yearInfo?.closedAt;
  const open = !!yearInfo && !closed;
  // Mirrors RegistryService.cancel: its own right (secretariat, senior pastor), never implied by asking for the number.
  const canCancel = (e: RegistryEntryDto) => open && mayCancel && !e.cancelledAt;
  // Mirrors RegistryService.updateText: manual, not cancelled, own number or whoever manages the registry.
  const canEdit = (e: RegistryEntryDto) => open && canTake && !e.cancelledAt && e.category === 'manual'
    && (canManage || e.createdBy === user?.id);
  // RegistryRepository.allocate gives no number until the start of the seeded year is confirmed.
  const awaitingStart = open && !yearInfo.startConfirmed;

  const selectYear = (year: number) => {
    setFormOpen(false);
    setTaken(null);
    registry.selectYear(year);
  };

  const downloadPdf = async () => {
    if (!yearInfo) return;
    setDownloading(true);
    setDownloadError('');
    try {
      await registryApi.downloadYearPdf(yearInfo.year);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : 'Registrul nu a putut fi descărcat.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-3 font-display text-3xl font-semibold tracking-tight text-ink">
          <BookOpen className="h-7 w-7 shrink-0" aria-hidden="true" />
          Registru de intrare-ieșire
        </h1>
        {registry.years && (
          <RegistryYearPicker years={registry.years} selectedYear={registry.selectedYear} onSelect={selectYear} />
        )}
      </div>

      {registry.error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{registry.error}</p>}
      {!yearInfo && !registry.error && <p className="text-ink-soft">Se încarcă…</p>}

      {yearInfo && (
        <>
          {closed && <ClosedYearBanner closingNote={yearInfo.closingNote} />}
          {awaitingStart && !canManage && (
            <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900">
              Registrul încă nu a fost pornit. Secretarul trebuie să confirme numărul de pornire.
            </p>
          )}
          {awaitingStart && canManage && (
            <StartNumberBanner
              key={`${yearInfo.year}-${yearInfo.startNumber}`}
              year={yearInfo.year}
              startNumber={yearInfo.startNumber}
              onConfirmed={registry.reload}
            />
          )}
          {open && canManage && !yearInfo.isCurrent && (
            <CloseYearButton year={yearInfo.year} onClosed={registry.reload} />
          )}
          {open && <RegistryStats year={yearInfo} />}

          <RegistryToolbar
            search={registry.search}
            onSearchChange={registry.setSearch}
            filter={registry.filter}
            onFilterChange={registry.setFilter}
            onTakeNumber={open && canTake && !awaitingStart ? () => { setTaken(null); setFormOpen(true); } : null}
            onDownloadPdf={downloadPdf}
            downloading={downloading}
          />
          {downloadError && <p role="alert" className="text-base text-red-700">{downloadError}</p>}

          {formOpen && (
            <TakeNumberForm
              nextNumber={yearInfo.nextNumber}
              onClose={() => setFormOpen(false)}
              onTaken={entry => { setFormOpen(false); setTaken(entry); registry.reload(); }}
            />
          )}
          {taken && <TakenNumberCard entry={taken} onClose={() => setTaken(null)} />}

          {registry.entries === null
            ? !registry.error && <p className="text-ink-soft">Se încarcă…</p>
            : (
              <RegistryEntryList
                entries={registry.entries}
                startNumber={registry.filtersActive ? null : yearInfo.startNumber}
                canCancel={canCancel}
                onCancel={setCancelling}
                canEdit={canEdit}
                onEdit={setEditing}
                emptyText={registry.filtersActive ? 'Nu am găsit niciun număr.' : 'Încă nu s-a dat niciun număr în acest an.'}
              />
            )}
        </>
      )}

      {editing && (
        <EditEntryDialog
          entry={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); registry.reload(); }}
        />
      )}
      {cancelling && (
        <CancelEntryDialog
          entry={cancelling}
          onClose={() => setCancelling(null)}
          onCancelled={() => { setCancelling(null); registry.reload(); }}
        />
      )}
    </div>
  );
}
