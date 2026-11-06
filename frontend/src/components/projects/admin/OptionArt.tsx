/** Small illustrations for the stage editor's choice cards: show what each option looks like. */

const frame = 'flex h-14 w-full items-center rounded-xl bg-ground px-3';

/** Progress bar about two thirds full. */
export function BarArt() {
  return (
    <div aria-hidden="true" className={frame}>
      <div className="h-3 w-full rounded-full bg-slate-200">
        <div className="h-full w-2/3 rounded-full bg-brand" />
      </div>
    </div>
  );
}

/** A small wall: the first bricks filled, the rest outlined. */
export function BricksArt() {
  return (
    <div aria-hidden="true" className={`${frame} justify-center`}>
      <div className="grid grid-cols-8 gap-0.5">
        {Array.from({ length: 16 }, (_, i) => (
          <span key={i} className={`h-3 w-4 rounded-[2px] ${i < 11 ? 'bg-brand' : 'border border-slate-300 bg-white'}`} />
        ))}
      </div>
    </div>
  );
}

/** Fixed amount: a bar with a goal flag at its end. */
export function FixedTargetArt() {
  return (
    <div aria-hidden="true" className={`${frame} gap-2`}>
      <div className="h-3 flex-1 rounded-full bg-slate-200">
        <div className="h-full w-3/4 rounded-full bg-brand" />
      </div>
      <svg viewBox="0 0 16 20" className="h-5 w-4 text-brand" fill="currentColor"><rect x="1" y="1" width="2" height="18" /><path d="M3 2h11l-3 4 3 4H3z" /></svg>
    </div>
  );
}

/** Open target: reached steps, then the next one shown faintly. */
export function OpenTargetArt() {
  return (
    <div aria-hidden="true" className={`${frame} gap-1.5`}>
      <span className="h-3 flex-1 rounded-full bg-brand" />
      <span className="h-3 flex-1 rounded-full bg-brand" />
      <span className="h-3 flex-1 rounded-full bg-slate-200"><span className="block h-full w-1/2 rounded-full bg-brand" /></span>
      <span className="h-3 flex-1 rounded-full border border-dashed border-slate-300" />
    </div>
  );
}

/** No target: just the raised amount. */
export function NoTargetArt() {
  return (
    <div aria-hidden="true" className={`${frame} justify-center`}>
      <span className="font-display text-xl font-semibold text-brand-ink">12.450 lei</span>
    </div>
  );
}
