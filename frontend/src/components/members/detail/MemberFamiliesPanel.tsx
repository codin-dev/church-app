'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { MemberFamily } from '@/lib/familyApi';

const RELATIONSHIP: Record<string, string> = { head: 'Cap de familie', spouse: 'Soț/Soție', child: 'Copil', parent: 'Părinte' };

/** The families this member belongs to, each opening the family page */
export default function MemberFamiliesPanel({ families, loading }: { families: MemberFamily[]; loading: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-xl font-semibold">Familii</h2>
      {loading ? (
        <p className="text-slate-500">Se încarcă…</p>
      ) : families.length === 0 ? (
        <p className="text-slate-500">Nu aparține niciunei familii.</p>
      ) : (
        <div className="space-y-2">
          {families.map(family => (
            <Link key={family.id} href={`/dashboard/families/${family.id}`}
              className="flex min-h-14 items-center justify-between rounded-xl border border-line px-4 py-3 hover:bg-slate-50">
              <span>
                <span className="block font-medium text-slate-900">{family.family_name}</span>
                <span className="block text-sm text-slate-600">
                  {RELATIONSHIP[family.relationship_type] || family.relationship_type} · {family.member_count} {family.member_count === 1 ? 'persoană' : 'persoane'}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
