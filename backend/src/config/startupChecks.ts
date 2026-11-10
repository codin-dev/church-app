import { EMAIL_KEY_FORMAT } from '../services/EmailSettingsService';

/** Problems with the environment that would only show up weeks later; empty when everything is fine. */
export function checkStartupKeys(env: NodeJS.ProcessEnv): string[] {
  const problems: string[] = [];
  if (!EMAIL_KEY_FORMAT.test(env.EMAIL_SETTINGS_ENCRYPTION_KEY || '')) {
    problems.push('EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.');
  }
  return problems;
}
