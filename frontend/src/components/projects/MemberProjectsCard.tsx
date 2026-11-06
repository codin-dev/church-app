'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FolderHeart } from 'lucide-react';
import { projectsApi, type AdminProjectListItem } from '@/lib/api/projects';

/** Dashboard card for members: links to the projects they may see. Renders nothing when there are none. */
export default function MemberProjectsCard() {
  const [items, setItems] = useState<AdminProjectListItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    projectsApi.memberList()
      .then(list => { if (!cancelled) setItems(list); })
      .catch(() => { /* the card is optional: stay hidden on errors */ });
    return () => { cancelled = true; };
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
      <div className="flex items-center gap-4 mb-4">
        <div className="bg-brand-50 text-brand-ink w-12 h-12 rounded-2xl flex items-center justify-center">
          <FolderHeart className="h-6 w-6" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Proiectele bisericii</h2>
          <p className="text-sm text-slate-600">Vezi cum merg proiectele bisericii</p>
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {items.map(p => (
          <li key={p.id}>
            <Link
              href={`/proiecte/${p.slug}`}
              className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4 py-2 font-semibold text-brand-ink transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {p.title} <span aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
