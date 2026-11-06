import type { PublicProjectDto, PublicStageDto } from '@/lib/api/projects';
import { findIbanAsWritten, formatCount } from '@/lib/projectFormat';
import QrCode from './QrCode';
import StageProgressView from './StageProgressView';
import { sizeClasses } from './progressStyles';

type PresentationScreenProps = {
  project: PublicProjectDto;
  stage: PublicStageDto;
  /** Public page of the project, encoded in the QR code; null hides the code. */
  publicUrl: string | null;
};

/**
 * How to give, for the footer: „Transfer: <IBAN as written>” when the instructions hold an IBAN
 * (never cut), otherwise their first non-empty line.
 */
function howToGiveText(text: string | null): { text: string; iban: boolean } | null {
  if (!text) return null;
  const iban = findIbanAsWritten(text);
  if (iban) return { text: `Transfer: ${iban}`, iban: true };
  const first = text.split('\n').map(line => line.trim()).find(Boolean);
  return first ? { text: first, iban: false } : null;
}

/**
 * The projector slide of one stage, on navy: eyebrow, stage title and gold rule, the QR code for
 * public projects, the stage progress view and a footer with the contribution count and how to give.
 * Must be rendered inside a 16:9 `@container`; every size is in `cqw` of that container
 * (proportional to the 1280 × 720 mockups).
 */
export default function PresentationScreen({ project, stage, publicUrl }: PresentationScreenProps) {
  const s = sizeClasses('screen');
  const stages = [...project.stages].sort((a, b) => a.position - b.position);
  const number = stages.findIndex(st => st.id === stage.id) + 1;
  const howToGive = howToGiveText(project.contributionInfo);
  const qrValue = project.visibility === 'public' ? publicUrl : null;

  return (
    <div className="flex h-full flex-col gap-[clamp(1rem,2.2cqw,3rem)] px-[6.25cqw] pb-[3.2cqw] pt-[4.6cqw]">
      <header className="flex items-start justify-between gap-[2.5cqw]">
        <div className="flex min-w-0 flex-col gap-[clamp(0.5rem,1.1cqw,1.5rem)]">
          <p className="text-[clamp(1rem,1.41cqw,2rem)] font-semibold leading-tight tracking-[0.16em] text-brand-200">
            {project.title.toLocaleUpperCase('ro-RO')} · ETAPA {number} DIN {stages.length}
          </p>
          {/* leading > 1 keeps descenders (g, p) of a second line off the gold rule; long titles get a smaller size. */}
          <h1 className={`line-clamp-2 pb-[0.2cqw] font-display ${stage.title.length > 24 ? 'text-[clamp(2.25rem,4.4cqw,5.5rem)]' : 'text-[clamp(2.75rem,5.94cqw,7.5rem)]'} font-semibold leading-[1.1] tracking-[-0.01em] text-white`}>
            {stage.title}
          </h1>
          <div className="h-[clamp(3px,0.31cqw,6px)] w-[6.25cqw] rounded-full bg-accent" aria-hidden="true" />
        </div>
        {qrValue && (
          <div className="flex shrink-0 items-center gap-[1.4cqw]">
            <p className="text-right text-[clamp(1rem,1.41cqw,2rem)] leading-snug text-brand-100/80">
              Scanează codul ca să vezi
              <br />
              detaliile pe telefon
            </p>
            <div className="size-[9.06cqw] rounded-[1.25cqw] bg-white p-[0.7cqw]">
              <QrCode value={qrValue} size={320} />
            </div>
          </div>
        )}
      </header>

      <section aria-label="Progresul etapei" className="flex min-h-0 flex-1 flex-col justify-center">
        <StageProgressView key={stage.id} stage={stage} size="screen" tone="navy" />
      </section>

      <footer className={`flex items-center justify-between gap-[2.5cqw] border-t border-white/15 pt-[1.7cqw] ${s.small}`}>
        <p className="shrink-0 text-white">{formatCount(stage.contributionCount, 'contribuție', 'contribuții')}</p>
        {howToGive && (
          <p className={`min-w-0 text-right text-brand-100/85 ${howToGive.iban ? 'break-words' : 'line-clamp-2'}`}>
            {howToGive.text}
          </p>
        )}
      </footer>
    </div>
  );
}
