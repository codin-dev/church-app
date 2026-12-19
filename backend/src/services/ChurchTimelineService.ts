import { ChurchTimelineRepository } from '../repositories/ChurchTimelineRepository';
import type { TimelineAccess, TimelineBucket, TimelineKind, TimelineSource } from '../types/churchTimeline';
import { todayInBucharest } from '../utils/bucharestDate';

function summarize(buckets: TimelineBucket[], access: TimelineAccess) {
  const sources: TimelineSource[] = [];
  if (access.membership) sources.push('membership');
  if (access.eventRegister) sources.push('event_register');

  const sourceCoverage = sources.map(source => {
    const rows = buckets.filter(bucket => bucket.source === source && bucket.year !== null);
    const years = rows.flatMap(row => row.year === null ? [] : [row.year]);
    return {
      source,
      firstRecordedYear: years.length ? Math.min(...years) : null,
      lastRecordedYear: years.length ? Math.max(...years) : null,
      undatedCount: buckets.find(bucket => bucket.year === null && bucket.source === source)?.count ?? 0,
    };
  });

  const totals = new Map<number, number>();
  for (const { year, count } of buckets) {
    if (year !== null) totals.set(year, (totals.get(year) ?? 0) + count);
  }
  return {
    years: [...totals].sort(([a], [b]) => b - a).map(([year, total]) => ({ year, total })),
    sources: sourceCoverage,
    undatedCount: sourceCoverage.reduce((total, source) => total + source.undatedCount, 0),
  };
}

export class ChurchTimelineService {
  private readonly repository = new ChurchTimelineRepository();

  async years(access: TimelineAccess) {
    return summarize(await this.repository.years(todayInBucharest(), access), access);
  }

  async year(year: number, access: TimelineAccess) {
    const { entries, buckets } = await this.repository.year(todayInBucharest(), access, year);
    const { sources, undatedCount } = summarize(buckets, access);
    const byKind: Partial<Record<TimelineKind, number>> = {};
    for (const entry of entries) byKind[entry.kind] = (byKind[entry.kind] ?? 0) + 1;

    const coverage = sources.map(source => {
      const { firstRecordedYear: first, lastRecordedYear: last } = source;
      const status = first === null || last === null ? 'no_dated_records'
        : year < first || year > last ? 'outside_recorded_range'
          : 'unverified';
      return { ...source, status };
    });
    const coverageState = coverage.some(source => source.status !== 'unverified') ? 'incomplete' : 'unverified';
    return { year, entries, totals: { total: entries.length, byKind }, coverageState, coverage, undatedCount };
  }

  undated(page: number, access: TimelineAccess) {
    return this.repository.undated(todayInBucharest(), access, page);
  }
}
