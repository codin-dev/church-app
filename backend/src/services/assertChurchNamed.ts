import { ValidationError } from '../utils/errors';
import { SettingsService } from './SettingsService';

export const CHURCH_NAME_REQUIRED_MESSAGE = 'Completați numele bisericii în Setări înainte de a emite documente.';

/** Refuses to issue a document while the church has no name, so no letterhead goes out with a placeholder */
export async function assertChurchNamed(settings: Pick<SettingsService, 'getSettings'> = new SettingsService()): Promise<void> {
  const { church_name: name } = await settings.getSettings();
  if (!(name ?? '').trim()) throw new ValidationError(CHURCH_NAME_REQUIRED_MESSAGE);
}
