import { pool } from '../config/database';
import { SMSSettings, SMSProviderType, SMSProviderConfig } from '../types/sms';
import { Logger } from '../utils/logger';
import { openSmsRow, sealSmsConfig } from '../services/smsConfigSecrets';

const logger = new Logger('SmsSettingsRepository');

export class SmsSettingsRepository {
  /**
   * Get the currently active SMS provider
   */
  async getActiveProvider(): Promise<SMSSettings | null> {
    try {
      const result = await pool.query<SMSSettings>(
        'SELECT * FROM sms_settings WHERE is_active = true LIMIT 1'
      );

      return openSmsRow(result.rows[0]) || null;
    } catch (error) {
      logger.error('Error fetching active provider', error as Error);
      throw error;
    }
  }

  /**
   * Get all SMS provider configurations
   */
  async findAll(): Promise<SMSSettings[]> {
    try {
      const result = await pool.query<SMSSettings>(
        'SELECT * FROM sms_settings ORDER BY provider ASC'
      );

      return result.rows.map(openSmsRow);
    } catch (error) {
      logger.error('Error fetching all providers', error as Error);
      throw error;
    }
  }

  /**
   * Find SMS settings by provider type
   */
  async findByProvider(provider: SMSProviderType): Promise<SMSSettings | null> {
    try {
      const result = await pool.query<SMSSettings>(
        'SELECT * FROM sms_settings WHERE provider = $1',
        [provider]
      );

      return openSmsRow(result.rows[0]) || null;
    } catch (error) {
      logger.error('Error fetching provider by type', error as Error);
      throw error;
    }
  }

  /**
   * Find SMS settings by ID
   */
  async findById(id: number): Promise<SMSSettings | null> {
    try {
      const result = await pool.query<SMSSettings>(
        'SELECT * FROM sms_settings WHERE id = $1',
        [id]
      );

      return openSmsRow(result.rows[0]) || null;
    } catch (error) {
      logger.error('Error fetching provider by ID', error as Error);
      throw error;
    }
  }

  /**
   * Create new SMS provider configuration
   */
  async create(
    provider: SMSProviderType,
    config: SMSProviderConfig,
    userId?: number
  ): Promise<SMSSettings> {
    try {
      const result = await pool.query<SMSSettings>(
        `INSERT INTO sms_settings (provider, config, is_active, updated_by)
         VALUES ($1, $2, false, $3)
         RETURNING *`,
        [provider, JSON.stringify(sealSmsConfig(config)), userId || null]
      );

      logger.info('Created SMS provider configuration', { provider, userId });

      return openSmsRow(result.rows[0]);
    } catch (error) {
      logger.error('Error creating provider configuration', error as Error);
      throw error;
    }
  }

  /**
   * Update SMS provider configuration
   */
  async update(
    id: number,
    config: SMSProviderConfig,
    userId?: number
  ): Promise<SMSSettings> {
    try {
      const result = await pool.query<SMSSettings>(
        `UPDATE sms_settings
         SET config = $1, updated_by = $2, updated_at = CURRENT_TIMESTAMP
         WHERE id = $3
         RETURNING *`,
        [JSON.stringify(sealSmsConfig(config)), userId || null, id]
      );

      if (!result.rows[0]) {
        throw new Error(`SMS settings with ID ${id} not found`);
      }

      logger.info('Updated SMS provider configuration', { id, userId });

      return openSmsRow(result.rows[0]);
    } catch (error) {
      logger.error('Error updating provider configuration', error as Error);
      throw error;
    }
  }

  /**
   * Activate a specific provider (deactivates all others)
   */
  async activate(id: number, userId?: number): Promise<SMSSettings> {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      // Deactivate all providers
      await client.query('UPDATE sms_settings SET is_active = false');

      // Activate the specified provider
      const result = await client.query<SMSSettings>(
        `UPDATE sms_settings
         SET is_active = true, updated_by = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING *`,
        [userId || null, id]
      );

      if (!result.rows[0]) {
        throw new Error(`SMS settings with ID ${id} not found`);
      }

      await client.query('COMMIT');

      logger.info('Activated SMS provider', { id, provider: result.rows[0].provider, userId });

      return openSmsRow(result.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Error activating provider', error as Error);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Delete SMS provider configuration
   * Only allow deletion if provider is not active
   */
  async delete(id: number): Promise<void> {
    try {
      // Check if provider is active
      const provider = await this.findById(id);
      if (!provider) {
        throw new Error(`SMS settings with ID ${id} not found`);
      }

      if (provider.is_active) {
        throw new Error('Cannot delete active SMS provider');
      }

      await pool.query('DELETE FROM sms_settings WHERE id = $1', [id]);

      logger.info('Deleted SMS provider configuration', { id, provider: provider.provider });
    } catch (error) {
      logger.error('Error deleting provider configuration', error as Error);
      throw error;
    }
  }
}
