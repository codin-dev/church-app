import { DEFAULT_LEADER_WORDS, LeaderWords, leaderWords } from '../utils/leaderWords';
import { SettingsService } from './SettingsService';

let settings: SettingsService | null = null;

/** The leader's words as the church set them (cached with the settings); the defaults when they cannot be read */
export async function loadLeaderWords(): Promise<LeaderWords> {
  try {
    settings ??= new SettingsService();
    const identity = await settings.getChurchIdentity();
    return leaderWords(identity.leaderTitle, identity.leaderTitlePlural);
  } catch {
    return DEFAULT_LEADER_WORDS;
  }
}
