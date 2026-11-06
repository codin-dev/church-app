import { formatCount, formatLei } from '@/lib/projectFormat';
import RaisedAmount from './RaisedAmount';
import { REACHED_TEXT, sizeClasses, toneClasses, type ProgressProps } from './progressStyles';

type BrickWallProps = ProgressProps & { brickValue: number };

const PER_ROW = 10;
/** Same limit as the server (ProjectService.MAX_BRICKS): older data never renders an unbounded wall. */
export const MAX_BRICKS = 120;
type BrickState = 'full' | 'partial' | 'empty';
type Brick = { span: number; state: BrickState };

/** Rows from top to bottom; filled from the bottom row up, odd rows offset by half bricks at the ends. */
function buildRows(count: number, filled: number): Brick[][] {
  const rowCount = Math.ceil(count / PER_ROW);
  const rows: Brick[][] = [];
  for (let r = rowCount - 1; r >= 0; r--) {
    const inThisRow = Math.min(PER_ROW, count - r * PER_ROW);
    const filledHere = Math.max(0, Math.min(inThisRow, filled - r * PER_ROW));
    const widths = r % 2 === 1 && inThisRow > 1
      ? [0.5, ...Array<number>(inThisRow - 1).fill(1), 0.5]
      : Array<number>(inThisRow).fill(1);
    let at = 0;
    rows.push(widths.map(w => {
      const start = at;
      at += w;
      const state: BrickState = at <= filledHere + 1e-9 ? 'full' : start < filledHere ? 'partial' : 'empty';
      return { span: w * 2, state };
    }));
  }
  return rows;
}

function missingText(n: number): string {
  return n === 1 ? 'Mai lipsește o cărămidă' : `Mai lipsesc ${formatCount(n, 'cărămidă', 'cărămizi')}`;
}

/** Design C: a wall of bricks, each worth `brickValue` lei. Without a fixed target only the sum is shown. */
export default function BrickWall({ progress, size, tone, brickValue }: BrickWallProps) {
  const t = toneClasses(tone);
  const s = sizeClasses(size);
  if (progress.mode !== 'fixed' || brickValue <= 0) {
    return <RaisedAmount raised={progress.raised} size={size} tone={tone} />;
  }

  const { raised, target, reached } = progress;
  const wanted = Math.max(1, Math.ceil(target / brickValue));
  const count = Math.min(MAX_BRICKS, wanted);
  // Clamped walls keep their meaning: each of the 120 bricks then stands for target / 120.
  const brick = wanted > count ? target / count : brickValue;
  const filled = Math.min(count, raised / brick);
  const placed = Math.floor(filled);
  const rows = buildRows(count, filled);
  const screen = size === 'screen';
  // On the projector the rows share the height left by the presentation (at most 52 px at 1280 wide).
  const rowHeight = screen ? 'min-h-0 flex-1 max-h-[4.06cqw]' : 'h-5';
  const gap = screen ? 'gap-[clamp(4px,0.625cqw,12px)]' : 'gap-1';
  const brickClass: Record<BrickState, string> = {
    full: t.fill,
    partial: `${t.fill} opacity-45`,
    empty: `border-2 border-dashed ${tone === 'navy' ? 'border-white/25' : 'border-slate-300'}`,
  };

  return (
    <div className={`flex flex-col ${s.gap} ${screen ? 'min-h-0 flex-1' : ''}`}>
      {screen ? (
        <p className={`text-right ${t.text}`}>
          <span className={`block font-display font-semibold ${s.mid}`}>
            {placed} <span className={`text-[0.5em] ${t.eyebrow}`}>din {count}</span>
          </span>{' '}
          <span className={`mt-1.5 block ${s.small} ${t.soft}`}>cărămizi puse · {formatLei(raised)} strânși</span>
        </p>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <RaisedAmount raised={raised} size={size} tone={tone} hideLabel caption={`strânși din ${formatLei(target)}`} />
          <p className={`${s.small} ${t.soft}`}>
            <span className={`font-display text-2xl font-semibold ${t.text}`}>{placed}</span> din {count} cărămizi puse
          </p>
        </div>
      )}

      <div
        role="img"
        aria-label={`Am strâns ${formatLei(raised)} din ${formatLei(target)}: ${placed} din ${count} cărămizi puse`}
        className={`flex flex-col ${gap} ${screen ? 'min-h-0 flex-1 justify-end' : ''}`}
      >
        {rows.map((row, i) => (
          <div key={i} className={`grid grid-cols-20 ${gap} ${rowHeight}`}>
            {row.map((brick, j) => (
              <div
                key={j}
                className={`rounded-md ${brickClass[brick.state]}`}
                style={{ gridColumn: `span ${brick.span} / span ${brick.span}` }}
              />
            ))}
          </div>
        ))}
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-2 ${s.small} ${t.text}`}>
        <span className="flex items-center gap-3">
          <span className={`inline-block rounded-md ${t.fill} ${screen ? 'h-[2.2cqw] w-[4.4cqw]' : 'h-4 w-8'}`} aria-hidden="true" />
          = {formatLei(Math.round(brick * 100) / 100)}
        </span>
        {reached ? (
          <span className="font-semibold">{REACHED_TEXT}</span>
        ) : (
          <span className={t.soft}>
            {screen ? `${missingText(count - placed)} până la ${formatLei(target)} · ` : ''}Fiecare contribuție adaugă o cărămidă.
          </span>
        )}
      </div>
    </div>
  );
}
