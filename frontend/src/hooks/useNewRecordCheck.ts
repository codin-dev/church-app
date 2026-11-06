import { useState, useEffect } from 'react';
import { api } from '@/lib/api';

export type RecordType = 'members' | 'inventory' | 'songs';

/**
 * Hook for checking if a record is "new" based on its created_at timestamp
 * and the configured threshold for the record type.
 *
 * Different record types have different "new" periods:
 * - Members: 30 days (default)
 * - Inventory: 14 days (default)
 * - Songs: 7 days (default)
 */
export function useNewRecordCheck(type: RecordType) {
  const [newRecordDays, setNewRecordDays] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const response = await api.get<any>('/settings');
        if (response.success && response.data) {
          const defaults: Record<RecordType, number> = {
            members: 30,
            inventory: 14,
            songs: 7,
          };

          const settingKey = `new_record_days_${type}`;
          const value = response.data[settingKey];
          const days = parseInt(value || String(defaults[type]), 10);

          // Validate: must be between 1 and 90 days
          if (isNaN(days) || days < 1 || days > 90) {
            setNewRecordDays(defaults[type]);
          } else {
            setNewRecordDays(days);
          }
        }
      } catch (error) {
        console.error('Failed to load new record days setting:', error);
        // Use defaults if API fails
        const defaults: Record<RecordType, number> = {
          members: 30,
          inventory: 14,
          songs: 7,
        };
        setNewRecordDays(defaults[type]);
      } finally {
        setLoading(false);
      }
    };

    loadSettings();
  }, [type]);

  /**
   * Check if a record is considered "new" based on its creation date
   * @param createdAt - ISO date string or Date object
   * @returns true if the record is new, false otherwise
   */
  const isNew = (createdAt: string | Date | null | undefined): boolean => {
    if (!createdAt || newRecordDays === null) {
      return false;
    }

    const createdDate = typeof createdAt === 'string' ? new Date(createdAt) : createdAt;
    const now = new Date();
    const diffMs = now.getTime() - createdDate.getTime();
    const diffDays = diffMs / (1000 * 60 * 60 * 24);

    return diffDays <= newRecordDays;
  };

  return {
    isNew,
    newRecordDays,
    loading,
  };
}
