import { Lock } from 'lucide-react';

/** Marks a confidential letter or type: seen only by pastors and the people they allow */
export default function ConfidentialBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-3 py-0.5 text-xs font-medium text-violet-800">
      <Lock className="h-3 w-3" aria-hidden="true" /> Confidențială
    </span>
  );
}
