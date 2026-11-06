import { describe, expect, it } from 'vitest';
import { formatMemberAddress, letterValues, pickBody, LETTER_FIELDS } from '../letterText';
import { MISSING_VALUE, renderTemplate } from '../certificateText';

const SUBJECT = {
  recipientName: 'Popescu Andrei',
  recipientAddress: 'Str. Exemplu nr. 3\nLocalitatea Exemplu',
  churchName: 'Biserica Harului',
  churchAddress: 'Localitatea Exemplu',
  issuedOn: new Date(2026, 9, 27),
};

describe('letterValues', () => {
  it('fills the recipient name and the letter date', () => {
    const values = letterValues(SUBJECT);
    expect(values.nume).toBe('Popescu Andrei');
    expect(values.data).toBe('27.10.2026');
    expect(values.biserica).toBe('Biserica Harului');
  });

  it('leaves member-only dates empty for an outside recipient', () => {
    const values = letterValues(SUBJECT);
    expect(values.data_nasterii).toBe('');
    expect(values.membru_din).toBe('');
    expect(values.data_botez).toBe('');
  });

  it('offers every field key it fills', () => {
    expect(LETTER_FIELDS.map(f => f.key).sort()).toEqual(Object.keys(letterValues(SUBJECT)).sort());
  });
});

describe('pickBody', () => {
  const type = { body_male: '<p>frate</p>', body_female: '<p>soră</p>', body_neutral: '<p>neutru</p>' };

  it('picks the text of the variant', () => {
    expect(pickBody(type, 'M')).toBe('<p>frate</p>');
    expect(pickBody(type, 'F')).toBe('<p>soră</p>');
    expect(pickBody(type, 'N')).toBe('<p>neutru</p>');
  });

  it('falls back to the men\'s text when the neutral one is missing or blank', () => {
    expect(pickBody({ ...type, body_neutral: null }, 'N')).toBe('<p>frate</p>');
    expect(pickBody({ ...type, body_neutral: '<p></p>' }, 'N')).toBe('<p>frate</p>');
  });
});

describe('formatMemberAddress', () => {
  const empty = {
    address_street: null, address_street_no: null, address_block_no: null, address_stairway: null,
    address_floor: null, address_appartment_no: null, address_city: null,
  };

  it('prints only the city when nothing else is known', () => {
    expect(formatMemberAddress({ ...empty, address_city: 'Localitatea Exemplu' })).toBe('Localitatea Exemplu');
  });

  it('prints the street line and the city on two lines', () => {
    expect(formatMemberAddress({
      address_street: 'Str. Exemplu', address_street_no: '3', address_block_no: 'A', address_stairway: '1',
      address_floor: 2, address_appartment_no: 7, address_city: 'Localitatea Exemplu',
    })).toBe('Str. Exemplu nr. 3, bl. A, sc. 1, et. 2, ap. 7\nLocalitatea Exemplu');
  });

  it('is empty when the record has no address', () => {
    expect(formatMemberAddress(empty)).toBe('');
  });
});

describe('a letter template', () => {
  it('shows a missing address as MISSING_VALUE', () => {
    const html = renderTemplate('<p><span data-field="adresa">Adresa</span></p>', letterValues({ ...SUBJECT, recipientAddress: '' }));
    expect(html).toContain(MISSING_VALUE);
  });
});
