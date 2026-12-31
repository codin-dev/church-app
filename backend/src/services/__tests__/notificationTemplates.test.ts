import { describe, expect, it } from 'vitest';
import { approvalDefaults, defaults, parseRules } from '../approvalRules';
import { readRules, formatted } from '../notifications/rules';
import { verificationEmail, verificationSms } from '../../utils/verificationMessages';

describe('notification catalog', () => {
  it('upgrades the approval-only settings without overwriting existing messages', async () => {
    const rules = structuredClone(approvalDefaults);
    rules[0].body = 'Mesaj personalizat';
    const current = await readRules({ read: async () => JSON.stringify({ group: false, rules }) });
    expect(current.group).toBe(false);
    expect(current.rules[0].body).toBe('Mesaj personalizat');
    expect(current.rules.length).toBe(defaults.length);
  });

  it('uses the saved verification texts, preserves autofill and escapes HTML', () => {
    const rules = structuredClone(defaults);
    const code = rules.find(row => row.id === 'account_claim')!;
    code.message = 'Cod {code} | {church} | {validity}';
    code.text = 'Test {code} | {validity}';
    const saved = parseRules({ group: true, rules }).rules;
    const rendered = verificationEmail('<Test>', '123456', 'account_claim', saved);
    expect(rendered.text).toBe('Cod 123456 | <Test> | 10 minute');
    expect(rendered.html).not.toContain('<Test>');
    expect(verificationSms('Test', '123456', 'account_claim', saved)).toContain('Test 123456 | 10 minute');
  });

  it('blocks absent security variables, foreign links, unknown tokens and disabled verification', () => {
    for (const patch of [
      { message: 'Reset' }, { message: 'https://example.com\n{link}\n{validity}' },
      { message: '{link}\n{validity}\n{unknown}' }, { email: false }, { sms: true },
    ]) {
      const rules = structuredClone(defaults);
      Object.assign(rules.find(rule => rule.id === 'reset')!, patch);
      expect(() => parseRules({ group: true, rules })).toThrow();
    }
  });

  it('renders only one pass and removes line breaks from headers', () => {
    const result = formatted(defaults, 'broadcast', { title: 'Title\r\nNext', name: '{content}', content: 'Body' });
    expect(result.subject).toBe('Title Next');
    expect(result.message).toBe('Bună, {content},\n\nBody');
  });
});
