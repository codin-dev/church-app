import React from 'react';

interface NewRecordBadgeProps {
  isNew: boolean;
  className?: string;
}

/**
 * Badge component to display "NOU" (New) indicator for recent records
 */
export function NewRecordBadge({ isNew, className = '' }: NewRecordBadgeProps) {
  if (!isNew) {
    return null;
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-1 rounded-full border border-amber-100 text-xs font-semibold tracking-wide bg-amber-50 text-amber-900 ${className}`}
      title="Înregistrare nouă"
    >
      NOU
    </span>
  );
}
