import { describe, expect, it } from 'vitest';
import { contactAccountOwner, contactClaimant, phoneDigitVariants } from '../contactOwner';

const member = (id: number, registered: boolean, hasAccount = false) =>
  ({ id, is_registered_member: registered, has_account: hasAccount });

describe('contactClaimant', () => {
  it('lets the only person on a contact activate, once', () => {
    expect(contactClaimant([member(1, false)])).toEqual(member(1, false));
    expect(contactClaimant([member(1, false, true)])).toBeNull();
  });

  it('keeps a dependent on a parent\'s contact out, with or without the parent\'s account', () => {
    expect(contactClaimant([member(1, true), member(2, false)])).toEqual(member(1, true));
    expect(contactClaimant([member(1, true, true), member(2, false)])).toBeNull();
  });

  it('lets the registered member in even when a dependent already has an account', () => {
    expect(contactClaimant([member(1, true), member(2, false, true)])).toEqual(member(1, true));
  });

  it('gives a contact shared by equals to nobody', () => {
    expect(contactClaimant([member(1, true), member(2, true)])).toBe('shared');
    expect(contactClaimant([member(3, false), member(4, false)])).toBe('shared');
  });
});

describe('contactAccountOwner', () => {
  it('logs a shared phone in to the registered member\'s account, never guessing between equals', () => {
    const child = { id: 5, is_registered_member: false };
    const parent = { id: 9, is_registered_member: true };
    expect(contactAccountOwner([child, parent])).toBe(parent);
    expect(contactAccountOwner([child])).toBe(child);
    expect(contactAccountOwner([parent, { id: 12, is_registered_member: true }])).toBe('shared');
    expect(contactAccountOwner([child, { id: 13, is_registered_member: false }])).toBe('shared');
    expect(contactAccountOwner([])).toBeNull();
  });
});

describe('phoneDigitVariants', () => {
  it('matches both stored forms of a number', () => {
    expect(phoneDigitVariants('+40722000001')).toEqual(['40722000001', '0722000001']);
    expect(phoneDigitVariants('0722 000 001')).toEqual(['40722000001', '0722000001']);
  });
});
