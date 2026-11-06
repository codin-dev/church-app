import { useCallback, useEffect, useRef, useState } from 'react';
import { registryApi, type RegistryEntryDto, type RegistryListFilter, type RegistryYearDto } from '@/lib/api/registry';
import { registryToday } from '@/lib/registryNumber';

export type RegistryFilter = 'all' | 'in' | 'out' | 'cancelled';

const SEARCH_DELAY_MS = 300;

/** Placeholder for the current year before its first number exists on the server. */
function emptyYear(year: number): RegistryYearDto {
  return {
    year, nextNumber: 1, startNumber: 1, startConfirmed: true, closedAt: null, closedByName: null,
    closingNote: null, usedCount: 0, cancelledCount: 0, isCurrent: true,
  };
}

function toListFilter(year: number, filter: RegistryFilter, q: string): RegistryListFilter {
  const result: RegistryListFilter = { year };
  if (filter === 'in' || filter === 'out') result.direction = filter;
  if (filter === 'cancelled') result.cancelled = true;
  if (q.trim()) result.q = q.trim();
  return result;
}

/** Years, the selected year's rows, and the filters of the registry page. */
export function useRegistry(enabled: boolean) {
  const [years, setYears] = useState<RegistryYearDto[] | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [entries, setEntries] = useState<RegistryEntryDto[] | null>(null);
  const [filter, setFilter] = useState<RegistryFilter>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [error, setError] = useState('');

  const loadYears = useCallback(async () => {
    try {
      const list = await registryApi.listYears();
      const currentYear = Number(registryToday().slice(0, 4));
      const withCurrent = list.some(y => y.isCurrent) ? list : [emptyYear(currentYear), ...list];
      setYears(withCurrent);
      setSelectedYear(prev => prev ?? withCurrent.find(y => y.isCurrent)!.year);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nu am putut încărca registrul.');
    }
  }, []);

  // Only the latest request may set the rows: a slow answer for an earlier year or filter is dropped.
  const latestRequest = useRef(0);
  const params = useRef({ selectedYear, filter, debouncedSearch });

  const loadEntries = useCallback(async () => {
    const { selectedYear: year, filter: f, debouncedSearch: q } = params.current;
    if (year === null) return;
    const requestId = ++latestRequest.current;
    try {
      const rows = await registryApi.list(toListFilter(year, f, q));
      if (requestId !== latestRequest.current) return;
      setEntries(rows);
      setError('');
    } catch (e) {
      if (requestId !== latestRequest.current) return;
      setError(e instanceof Error ? e.message : 'Nu am putut încărca registrul.');
    }
  }, []);

  useEffect(() => {
    if (enabled) loadYears();
  }, [enabled, loadYears]);

  useEffect(() => {
    params.current = { selectedYear, filter, debouncedSearch };
    if (enabled) loadEntries();
  }, [enabled, loadEntries, selectedYear, filter, debouncedSearch]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const selectYear = (year: number) => {
    // The selected year is already loaded; clearing it would wait for a load that never comes.
    if (year === selectedYear) return;
    // Invalidate any request still in flight for the previous year.
    latestRequest.current += 1;
    setEntries(null);
    setSelectedYear(year);
  };

  /** After a change: the counters and the rows both move (rows for the filters in effect now). */
  const reload = useCallback(async () => {
    await Promise.all([loadYears(), loadEntries()]);
  }, [loadYears, loadEntries]);

  const yearInfo = years?.find(y => y.year === selectedYear) ?? null;
  const filtersActive = filter !== 'all' || debouncedSearch.trim() !== '';

  return {
    years, yearInfo, selectedYear, selectYear, entries, filter, setFilter, search, setSearch,
    filtersActive, error, reload,
  };
}
