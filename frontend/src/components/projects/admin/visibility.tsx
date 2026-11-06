import type { ProjectVisibility } from '@/lib/api/projects';

export const VISIBILITY_OPTIONS: { value: ProjectVisibility; label: string; hint: string }[] = [
  { value: 'draft', label: 'Draft', hint: 'Îl văd doar cei care administrează proiectele.' },
  { value: 'members', label: 'Doar membri', hint: 'Îl văd membrii care s-au autentificat.' },
  { value: 'public', label: 'Public', hint: 'Îl vede oricine are link-ul.' },
];

export function visibilityLabel(v: ProjectVisibility): string {
  return VISIBILITY_OPTIONS.find(o => o.value === v)?.label ?? v;
}

const BADGE: Record<ProjectVisibility, string> = {
  draft: 'bg-slate-100 text-slate-700',
  members: 'bg-amber-50 text-amber-900',
  public: 'bg-green-50 text-green-800',
};

export function VisibilityBadge({ visibility }: { visibility: ProjectVisibility }) {
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${BADGE[visibility]}`}>
      {visibilityLabel(visibility)}
    </span>
  );
}
