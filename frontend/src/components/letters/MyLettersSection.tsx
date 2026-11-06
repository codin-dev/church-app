'use client';

import { useEffect, useState } from 'react';
import { Lock, Mail } from 'lucide-react';
import { letterApi, type Letter } from '@/lib/letterApi';
import LetterDownloadList from './LetterDownloadList';
import { useLeaderWords } from '@/hooks/useLeaderWords';
import { upperFirst } from '@/lib/leaderWords';

/**
 * Letters on Documentele mele: those the church issued to this member, and the confidential letters a pastor gave
 * them to read. Each card is hidden when empty.
 */
export default function MyLettersSection() {
  const leader = useLeaderWords();
  const [letters, setLetters] = useState<Letter[]>([]);
  const [shared, setShared] = useState<Letter[]>([]);

  useEffect(() => {
    letterApi.mine()
      .then(r => r.success && r.data && setLetters(r.data))
      .catch(() => undefined);
    letterApi.shared()
      .then(r => r.success && r.data && setShared(r.data))
      .catch(() => undefined);
  }, []);

  // A confidential letter addressed to this member is already in the first card
  const own = new Set(letters.map(l => l.id));
  const sharedOnly = shared.filter(l => !own.has(l.id));

  return (
    <>
      {letters.length > 0 && (
        <LetterDownloadList id="my-letters" letters={letters} download={letterApi.downloadMinePdf}
          heading={<><Mail className="h-5 w-5 text-brand-ink" aria-hidden="true" /> Scrisori de la biserică</>} />
      )}
      {sharedOnly.length > 0 && (
        <LetterDownloadList id="shared-letters" letters={sharedOnly} download={letterApi.downloadSharedPdf}
          heading={<><Lock className="h-5 w-5 text-violet-800" aria-hidden="true" /> Scrisori confidențiale</>}
          note={`${upperFirst(leader.thePlural)} ți-au dat drept să le citești. Te rugăm să nu le dai mai departe.`} />
      )}
    </>
  );
}
