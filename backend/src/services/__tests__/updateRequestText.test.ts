import { describe, expect, it } from 'vitest';
import {
  SAMPLE_VALUES, TEMPLATE_KEYS, UPDATE_REQUEST_FIELDS, isEmailKey, isTemplateKey, renderEmail, renderShort,
  whatsappNumber, whatsappUrl,
} from '../updateRequestText';

describe('update request texts', () => {
  it('knows the four templates and which are emails', () => {
    expect(TEMPLATE_KEYS).toEqual(['short_no_account', 'short_with_account', 'email_no_account', 'email_with_account']);
    expect(isTemplateKey('email_with_account')).toBe(true);
    expect(isTemplateKey('fax')).toBe(false);
    expect(TEMPLATE_KEYS.filter(isEmailKey)).toEqual(['email_no_account', 'email_with_account']);
    expect(UPDATE_REQUEST_FIELDS.map(f => f.key)).toEqual(
      ['prenume', 'nume', 'biserica', 'link_site', 'link_activare', 'secretar_nume', 'secretar_telefon']);
  });

  it('fills the known fields of a short text and leaves the rest as typed', () => {
    expect(renderShort('Pace, {prenume}! {necunoscut}', SAMPLE_VALUES)).toBe('Pace, Ana! {necunoscut}');
  });

  it('shows the activation link of an email as a button, and as a plain link in the text part', () => {
    const email = renderEmail('Date', '<p>Activați: <span data-field="link_activare">x</span></p>', SAMPLE_VALUES);
    expect(email.html).toContain('href="https://exemplu.ro/claim-account"');
    expect(email.html).toContain('>Activează contul</a>');
    expect(email.text).toContain('Activează contul: https://exemplu.ro/claim-account');
  });

  it('shows the site link as «Intră în cont»', () => {
    const email = renderEmail('Date', '<p><span data-field="link_site">x</span></p>', SAMPLE_VALUES);
    expect(email.html).toContain('href="https://exemplu.ro"');
    expect(email.html).toContain('>Intră în cont</a>');
  });

  it('puts paragraphs and line breaks into the text part', () => {
    const email = renderEmail('Date', '<p>Pace, <span data-field="prenume">P</span>!</p><p>Mulțumesc!<br>Ion</p>', SAMPLE_VALUES);
    expect(email.text).toBe('Pace, Ana!\n\nMulțumesc!\nIon');
  });

  it('never lets scripts or event handlers into an email', () => {
    const email = renderEmail('Date', '<p>a</p><script>alert(1)</script><img src=x onerror=a()><a href="javascript:x">b</a>', SAMPLE_VALUES);
    expect(email.html).not.toContain('<script');
    expect(email.html).not.toContain('onerror');
    expect(email.html).not.toContain('javascript:');
  });

  it('keeps a subject on one line', () => {
    expect(renderEmail('Date\r\n{prenume}', '<p>a</p>', SAMPLE_VALUES).subject).toBe('DateAna');
  });

  it('writes the phone in international form for WhatsApp', () => {
    expect(whatsappNumber('0722 123 456')).toBe('40722123456');
    expect(whatsappNumber('+40722123456')).toBe('40722123456');
    expect(whatsappNumber('0040722123456')).toBe('40722123456');
    expect(whatsappNumber('+44 7700 900123')).toBe('447700900123');
    expect(whatsappNumber('123')).toBeNull();
  });

  it('builds the WhatsApp link with the text filled in', () => {
    expect(whatsappUrl('0722123456', 'Pace, Ana!\nx')).toBe('https://wa.me/40722123456?text=Pace%2C%20Ana!%0Ax');
    expect(whatsappUrl('12', 'x')).toBeNull();
  });
});
