import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../repositories/SmsSettingsRepository', () => ({
  SmsSettingsRepository: class {
    async getActiveProvider() {
      return { provider: 'console', config: {} };
    }
  },
}));

import { SMSService } from '../smsService';

describe('SMSService console provider', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.NODE_ENV = 'production';
  });

  afterAll(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  });

  it('never uses the console provider in production', async () => {
    const service = new SMSService();

    await expect(service.sendVerificationCode('+40712345678', '123456')).resolves.toBe(false);
    await expect(service.getCurrentProvider()).resolves.toBeNull();
  });
});
