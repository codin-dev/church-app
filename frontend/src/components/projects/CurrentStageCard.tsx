import Link from 'next/link';
import type { PublicStageDto } from '@/lib/api/projects';
import StageProgressView from './StageProgressView';

type CurrentStageCardProps = {
  slug: string;
  stage: PublicStageDto;
  stageNumber: number;
  stageCount: number;
};

/** Screen F navy card „Acum strângem pentru”. */
export default function CurrentStageCard({ slug, stage, stageNumber, stageCount }: CurrentStageCardProps) {
  return (
    <section
      aria-labelledby="etapa-curenta"
      className="flex flex-col gap-3.5 rounded-3xl bg-brand-deep p-5 text-white shadow-navy sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-semibold leading-[18px] tracking-[0.16em] text-brand-200">ACUM STRÂNGEM PENTRU</span>
        <span className="shrink-0 text-[13px] leading-[18px] text-brand-100/80">
          Etapa {stageNumber} din {stageCount}
        </span>
      </div>
      <h2 id="etapa-curenta" className="font-display text-[26px] font-semibold leading-[30px]">
        {stage.title}
      </h2>
      <StageProgressView stage={stage} size="card" tone="navy" />
      <Link
        href={`/proiecte/${slug}/etape/${stage.id}`}
        className="mt-1 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white text-base font-semibold text-brand-deep transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Vezi etapa <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}
