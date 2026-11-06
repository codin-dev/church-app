import type { SetupSteps } from '@/lib/setup';
import type { SettingsMap } from '@/lib/setupAdminApi';
import type { PreviewData } from '@/lib/setupSteps';

/** What every step component receives from the page. */
export type StepProps = {
  steps: SetupSteps;
  /** The one-time code read from the address; empty when there was none. */
  initialCode: string;
  /** Moves the wizard to another step (refreshes the status first). Resolves once the move is done. */
  onNavigate: (direction: 'back' | 'next') => Promise<void>;
  /** After the last step: the closing page. */
  onFinish: () => Promise<void>;
  /** The settings the backend has, read once by the page; null until they arrive. */
  settings: SettingsMap | null;
  /** Reads them again (after a step saved something). */
  reloadSettings: () => Promise<void>;
  /** The preview of the saved settings, for steps that do not change the look. */
  preview: PreviewData;
};
