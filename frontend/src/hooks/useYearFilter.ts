import { useMemo, useState } from 'react';

const yearOf = (value: string | null | undefined) => (value ? new Date(value).getFullYear() : NaN);

/**
 * Filters a list by the calendar year of a date field, starting on the current year.
 * `years` holds every year present in the items plus the current and selected ones, newest first.
 */
export function useYearFilter<T>(items: T[], getDate: (item: T) => string | null | undefined) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);

  const years = useMemo(() => {
    const found = new Set([currentYear, selectedYear]);
    for (const item of items) {
      const year = yearOf(getDate(item));
      if (!Number.isNaN(year)) found.add(year);
    }
    return [...found].sort((a, b) => b - a);
  }, [items, getDate, currentYear, selectedYear]);

  const visibleItems = useMemo(
    () => items.filter(item => yearOf(getDate(item)) === selectedYear),
    [items, getDate, selectedYear],
  );

  return { years, currentYear, selectedYear, setSelectedYear, visibleItems };
}
