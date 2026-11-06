'use client';

import type { ComponentType } from 'react';
import type { SetupStep } from '@/lib/setup';
import AdminStep from './AdminStep';
import AppearanceStep from './AppearanceStep';
import BackupStep from './BackupStep';
import ChurchStep from './ChurchStep';
import DocumentsStep from './DocumentsStep';
import DomainStep from './DomainStep';
import EmailStep from './EmailStep';
import ServantsStep from './ServantsStep';
import type { StepProps } from './stepTypes';

/** Where the steps plug in: every step of the wizard renders its own SetupShell. */
const STEP_COMPONENTS: Record<SetupStep, ComponentType<StepProps>> = {
  admin: AdminStep,
  church: ChurchStep,
  appearance: AppearanceStep,
  servants: ServantsStep,
  domain: DomainStep,
  email: EmailStep,
  backup: BackupStep,
  documents: DocumentsStep,
};

export function StepView({ step, ...props }: StepProps & { step: SetupStep }) {
  const Component = STEP_COMPONENTS[step];
  return <Component {...props} />;
}
