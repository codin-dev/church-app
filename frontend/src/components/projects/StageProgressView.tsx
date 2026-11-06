import type { PublicStageDto, StageProgress } from '@/lib/api/projects';
import BrickWall from './BrickWall';
import HorizonBar from './HorizonBar';
import ProgressBar from './ProgressBar';
import RaisedAmount from './RaisedAmount';
import ThresholdSteps from './ThresholdSteps';
import type { ProgressSize, ProgressTone } from './progressStyles';

type StageProgressViewProps = {
  stage: PublicStageDto;
  size: ProgressSize;
  tone: ProgressTone;
};

/** Open stages with at least one hand-defined threshold use the steps view (D); automatic-only ones the horizon (E). */
export function hasDefinedThresholds(progress: StageProgress): boolean {
  if (progress.mode !== 'open') return false;
  return [progress.next, progress.after, ...progress.reachedThresholds].some(t => t != null && t.auto === false);
}

/** Picks the progress visual for a stage: bar, bricks, steps, horizon, or the bare sum. */
export default function StageProgressView({ stage, size, tone }: StageProgressViewProps) {
  const { progress } = stage;
  switch (progress.mode) {
    case 'fixed':
      if (stage.displayStyle === 'bricks') {
        const brickValue = stage.brickValue ?? Math.max(1, Math.ceil(progress.target / 60));
        return <BrickWall progress={progress} size={size} tone={tone} brickValue={brickValue} />;
      }
      return <ProgressBar progress={progress} size={size} tone={tone} />;
    case 'open':
      return hasDefinedThresholds(progress)
        ? <ThresholdSteps progress={progress} size={size} tone={tone} />
        : <HorizonBar progress={progress} size={size} tone={tone} />;
    default:
      return <RaisedAmount raised={progress.raised} size={size} tone={tone} />;
  }
}
