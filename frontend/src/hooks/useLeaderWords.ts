'use client';

import { useMemo } from 'react';
import { useChurchIdentity } from './useChurchIdentity';
import { leaderWords, type LeaderWords } from '@/lib/leaderWords';

/** What the church calls its leader, with the Romanian forms a sentence needs (pastorul, pastorii, ...) */
export function useLeaderWords(): LeaderWords {
  const { leaderTitle, leaderTitlePlural } = useChurchIdentity();
  return useMemo(() => leaderWords(leaderTitle, leaderTitlePlural), [leaderTitle, leaderTitlePlural]);
}
