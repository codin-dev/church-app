import { ALERT_KEY } from '../repositories/ApprovalAlertRepository';
import { CHURCH_MAP_LOCATION_KEY } from '../types/communityMap';
import { pool } from '../config/database';
import { Logger } from '../utils/logger';
import { ValidationError } from '../utils/errors';
import { PENDING_PROXY_KEY, RECOVERY_KIT_FINGERPRINT_KEY, validateSettingsUpdate, withoutBlankSecrets, trimSecrets, trimTerms, sealSecretSettings } from './settingsKeys';
import { ChurchLogoService } from './ChurchLogoService';
import { isHexColor } from '../utils/colorContrast';
import { config } from '../config/env';
import { ModuleKey, knownModules } from '../modules/modules';
import { CacheService, CacheProviderFactory } from './cache';
import { resolveLeaderTerms } from '../utils/leaderWords';

const logger = new Logger('SettingsService');

export type ChurchSettings = Record<string, string | undefined>;

export interface ChurchIdentity {
  name: string;
  shortName: string;
  address: string;
  locality: string;
  primaryColor: string;
  accentColor: string;
  logoUrl: string;
  leaderTitle: string;
  leaderTitlePlural: string;
  commitments: string[];
  disabledModules: ModuleKey[];
}

export const DEFAULT_PRIMARY_COLOR = '#334155';
export const DEFAULT_ACCENT_COLOR = '#b45309';

/** Colors end up in CSS, so a stored value that is not a plain #rrggbb falls back to the default. */
function validColor(value: string | undefined, fallback: string): string {
  return isHexColor(value) ? value : fallback;
}

/** Parses a JSON list of strings, trimmed and without blanks (as the forms read it); anything else (including broken JSON) is an empty list. */
function parseStringList(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export class SettingsService {
  private settingsCache: CacheService<ChurchSettings>;
  private newRecordDaysCache: CacheService<number>;

  constructor() {
    const cacheProvider = CacheProviderFactory.getProvider();

    // Cache for all settings (5 minutes)
    this.settingsCache = new CacheService<ChurchSettings>({
      ttl: 5 * 60 * 1000,
      name: 'church_settings',
      provider: cacheProvider,
    });

    // Cache for frequently accessed new_record_days (10 minutes)
    this.newRecordDaysCache = new CacheService<number>({
      ttl: 10 * 60 * 1000,
      name: 'new_record_days',
      provider: cacheProvider,
    });
  }

  async getSettings(): Promise<ChurchSettings> {
    return this.settingsCache.getOrSet('all', async () => {
      const result = await pool.query(
        'SELECT setting_key, setting_value FROM church_settings'
      );

      const settings: ChurchSettings = {};
      result.rows.forEach((row) => {
        if (row.setting_key === ALERT_KEY) return;
        if (row.setting_key === PENDING_PROXY_KEY) return; // internal, holds a proxy config
        if (row.setting_key === RECOVERY_KIT_FINGERPRINT_KEY) return; // internal, derived from the secrets
        if (row.setting_key === CHURCH_MAP_LOCATION_KEY) return; // available through the authorized map endpoints
        settings[row.setting_key] = row.setting_value;
      });

      return settings;
    });
  }

  /** Public-safe subset of the settings: what the church is, never who or how it is configured internally. */
  async getChurchIdentity(): Promise<ChurchIdentity> {
    const settings = await this.getSettings();
    const name = settings.church_name || '';
    const version = (settings.church_logo_version || '').trim();
    const leaderTerms = resolveLeaderTerms(settings.term_leader, settings.term_leader_plural);
    const primaryColor = validColor(settings.church_primary_color, DEFAULT_PRIMARY_COLOR);
    // The generated icons are painted in the primary color, so the color is part of the version
    const urlVersion = version ? `${version}-${primaryColor.replace('#', '')}` : '';
    return {
      name,
      shortName: settings.church_short_name || name,
      address: settings.church_address || '',
      locality: settings.church_locality || '',
      primaryColor,
      accentColor: validColor(settings.church_accent_color, DEFAULT_ACCENT_COLOR),
      logoUrl: urlVersion ? `${config.server.apiPrefix}/public/church/logo?v=${encodeURIComponent(urlVersion)}` : '',
      leaderTitle: leaderTerms.title,
      leaderTitlePlural: leaderTerms.plural,
      commitments: parseStringList(settings.membership_commitments),
      disabledModules: knownModules(parseStringList(settings.disabled_modules)),
    };
  }

  /**
   * The church identity as the document templates expect it. The letterhead shows the locality,
   * or the address when there is none; the logo is embedded as a data URI.
   */
  async getDocumentChurch(): Promise<{
    churchName: string;
    churchAddress: string;
    churchTown: string;
    churchLogo: string;
    primaryColor: string;
    leaderTitle: string;
    commitments: string[];
  }> {
    const [identity, churchLogo] = await Promise.all([this.getChurchIdentity(), new ChurchLogoService().readDataUri()]);
    return {
      churchName: identity.name,
      churchAddress: identity.address,
      churchTown: identity.locality || identity.address,
      churchLogo,
      primaryColor: identity.primaryColor,
      leaderTitle: identity.leaderTitle,
      commitments: identity.commitments,
    };
  }

  /** Writes settings coming from a user: only allowed keys and valid values get through. */
  async updateSettings(settings: ChurchSettings, userId: number): Promise<ChurchSettings> {
    validateSettingsUpdate(settings);
    return this.writeSettings(sealSecretSettings(trimTerms(trimSecrets(withoutBlankSecrets(settings)))), userId);
  }

  /** Writes settings owned by the server itself (signatories, logo version), bypassing the user allowlist. */
  async writeSettings(
    settings: ChurchSettings,
    userId: number
  ): Promise<ChurchSettings> {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      for (const [key, value] of Object.entries(settings)) {
        if (value !== undefined) {
          await client.query(
            `INSERT INTO church_settings (setting_key, setting_value, updated_by)
             VALUES ($1, $2, $3)
             ON CONFLICT (setting_key)
             DO UPDATE SET setting_value = $2, updated_by = $3, updated_at = CURRENT_TIMESTAMP`,
            [key, value, userId]
          );
        }
      }

      await client.query('COMMIT');

      logger.info('Church settings updated', { userId });

      // Invalidate all caches on update
      this.settingsCache.invalidateAll();
      this.newRecordDaysCache.invalidateAll();

      return this.getSettings();
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Drops the cached settings, for callers that wrote church_settings through their own transaction (after its commit) */
  invalidateCache(): void {
    this.settingsCache.invalidateAll();
    this.newRecordDaysCache.invalidateAll();
  }

  async getSetting(key: string): Promise<string | null> {
    const settings = await this.getSettings();
    return settings[key] || null;
  }

  async getNewRecordDays(type: 'members' | 'inventory'): Promise<number> {
    const defaults: Record<string, number> = {
      members: 30,
      inventory: 14,
    };

    return this.newRecordDaysCache.getOrSet(type, async () => {
      const settingKey = `new_record_days_${type}`;
      const value = await this.getSetting(settingKey);
      const days = parseInt(value || String(defaults[type]), 10);

      // Validate: must be between 1 and 90 days
      if (isNaN(days) || days < 1 || days > 90) {
        logger.warn(`Invalid ${settingKey} setting, using default ${defaults[type]}`, { value });
        return defaults[type];
      }

      return days;
    });
  }

  /**
   * Update WebAuthn settings with validation
   */
  async updateWebAuthnSettings(
    settings: Record<string, string | boolean>,
    userId: number
  ): Promise<void> {
    // Validate: at least one auth method must be enabled if WebAuthn is enabled
    if (settings.webauthn_enabled === true || settings.webauthn_enabled === 'true') {
      const platformAuth = settings.webauthn_platform_authenticators === true ||
                          settings.webauthn_platform_authenticators === 'true';
      const hybridAuth = settings.webauthn_hybrid_authenticators === true ||
                        settings.webauthn_hybrid_authenticators === 'true';

      if (!platformAuth && !hybridAuth) {
        throw new ValidationError(
          'Trebuie să activați cel puțin o metodă de autentificare (Platform SAU Hybrid)'
        );
      }
    }

    // Convert booleans to strings for storage
    const settingsToStore: Record<string, string> = {};
    for (const [key, value] of Object.entries(settings)) {
      settingsToStore[key] = typeof value === 'boolean' ? String(value) : value;
    }

    // Update settings using the generic method
    await this.updateSettings(settingsToStore as any, userId);

    // Also invalidate WebAuthn config cache
    // We need to import WebAuthnService to call invalidateConfigCache
    // To avoid circular dependency, we'll just clear the cache by name
    const cacheProvider = CacheProviderFactory.getProvider();
    await cacheProvider.delete('webauthn_config:config');

    logger.info('WebAuthn settings updated and cache invalidated', { userId });
  }
}
