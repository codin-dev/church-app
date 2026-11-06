/**
 * Phone number validation and normalization utilities for E.164 format
 */

/**
 * Check if a phone number is in valid E.164 format
 * Valid format: +[country code][number] (e.g., +40712345678)
 */
export function isValidE164(phoneNumber: string | null | undefined): boolean {
  if (!phoneNumber) return false;

  // E.164 format: + followed by 1-15 digits
  const e164Regex = /^\+[1-9]\d{1,14}$/;
  return e164Regex.test(phoneNumber);
}

/**
 * Normalize Romanian phone number to E.164 format
 * Handles various input formats:
 * - 0712345678 → +40712345678
 * - 712345678 → +40712345678
 * - 40712345678 → +40712345678
 * - +40712345678 → +40712345678 (already valid)
 */
export function normalizeRomanianPhone(phoneNumber: string | null | undefined): string | null {
  if (!phoneNumber) return null;

  // Remove all non-digit characters except leading +
  let cleaned = phoneNumber.trim();
  const hasPlus = cleaned.startsWith('+');
  cleaned = cleaned.replace(/\D/g, '');

  if (!cleaned) return null;

  // Handle different formats
  if (hasPlus && cleaned.startsWith('40')) {
    // Already has +40, just validate length
    if (cleaned.length === 11) {
      return '+' + cleaned;
    }
  } else if (cleaned.startsWith('40')) {
    // Has 40 but no +
    if (cleaned.length === 11) {
      return '+' + cleaned;
    }
  } else if (cleaned.startsWith('0')) {
    // Starts with 0 (national format)
    if (cleaned.length === 10) {
      return '+40' + cleaned.substring(1);
    }
  } else if (cleaned.length === 9) {
    // Missing both 0 and country code
    return '+40' + cleaned;
  }

  // If nothing matched, return null (invalid format)
  return null;
}

export function normalizePhoneNumber(phoneNumber: string | null | undefined): string | null {
  if (!phoneNumber) return null;

  const input = phoneNumber.trim();
  if (!/^\+?[\d\s().-]+$/.test(input)) return null;

  const digits = input.replace(/\D/g, '');
  if (!digits) return null;

  if (input.startsWith('+')) {
    const normalized = `+${digits}`;
    return isValidE164(normalized) ? normalized : null;
  }

  if (digits.startsWith('00')) {
    const normalized = `+${digits.slice(2)}`;
    return isValidE164(normalized) ? normalized : null;
  }

  const romanian = normalizeRomanianPhone(input);
  if (romanian) return romanian;

  if (/^[1-9]\d{10,14}$/.test(digits)) {
    return `+${digits}`;
  }

  return null;
}

/**
 * Get validation error message for phone number
 */
export function getPhoneValidationError(phoneNumber: string | null | undefined): string | null {
  if (!phoneNumber) return null;

  if (!normalizePhoneNumber(phoneNumber)) {
    return 'Număr invalid. Introduceți un număr românesc sau un număr internațional cu prefixul +.';
  }

  return null;
}

/**
 * Format phone number input as user types (auto-add + if needed)
 */
export function formatPhoneInput(value: string): string {
  // Remove all non-digit characters except +
  let cleaned = value.replace(/[^\d+]/g, '');

  // Ensure it starts with +
  if (cleaned && !cleaned.startsWith('+')) {
    cleaned = '+' + cleaned;
  }

  return cleaned;
}
