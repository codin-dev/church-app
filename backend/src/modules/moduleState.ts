import { ModuleKey } from './modules';
import { SettingsService } from '../services/SettingsService';

let settings: SettingsService | null = null;

/** Whether the church has the module switched on (cached settings, so cheap to call). */
export async function isModuleOn(key: ModuleKey): Promise<boolean> {
  settings ??= new SettingsService();
  const { disabledModules } = await settings.getChurchIdentity();
  return !(disabledModules as string[]).includes(key);
}
