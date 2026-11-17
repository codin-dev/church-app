import { describe, it, expect } from 'vitest';
import { loadProviderClass } from '../loadProvider';

describe('loadProviderClass', () => {
  it('loads the oidc-provider class', async () => {
    expect(typeof (await loadProviderClass())).toBe('function');
  });
});
