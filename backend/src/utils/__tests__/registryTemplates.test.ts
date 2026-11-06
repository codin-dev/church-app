import { readFileSync } from 'fs';
import path from 'path';
import handlebars from 'handlebars';
import { describe, expect, it, vi } from 'vitest';

vi.mock('puppeteer', () => ({ default: { launch: vi.fn() } }));
// Registers the template helpers (eq, formatDate, ...) on the shared handlebars instance
import '../pdfGenerator';

const render = (name: string, data: Record<string, unknown>) =>
  handlebars.compile(readFileSync(path.join(__dirname, '../../templates', `${name}.html`), 'utf8'))(data);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('registration_form template', () => {
  it('prints the registry number on the "NR." line', () => {
    const html = render('registration_form', { id: 8, registryNumber: 'Nr. 12 / 23.10.2026' });
    expect(text(html)).toContain('CERERE DE MEMBRU Nr. 12 / 23.10.2026');
    expect(html).not.toContain('NR. _______');
  });

  it('keeps the blank line when the request has no number yet', () => {
    expect(text(render('registration_form', { id: 8 }))).toContain('CERERE DE MEMBRU NR. _______');
  });
});

describe('registry_year template', () => {
  const row = { number: 148, date: '23.10.2026', type: 'Intrare', subject: 'Cerere', counterparty: '', notes: 'rezolvată prin nr. 149' };

  it('shows the grey line for the numbers before the registry', () => {
    const html = render('registry_year', {
      year: 2026, rows: [row], earlierNumbersNote: 'Numerele mai mici de 148 au fost date înainte de registru.',
    });
    expect(html).toContain('<tr class="earlier"><td colspan="6">Numerele mai mici de 148 au fost date înainte de registru.</td></tr>');
    expect(text(html)).toContain('rezolvată prin nr. 149');
  });

  it('has no such line for a year that starts at 1', () => {
    expect(render('registry_year', { year: 2027, rows: [row], earlierNumbersNote: null })).not.toContain('class="earlier"');
  });
});

describe('church identity in generated documents', () => {
  it('registration form shows the configured church', () => {
    const commitments = ['Regulile bisericii', 'Rânduiala și îndatoririle membrilor bisericii'];
    const out = text(render('registration_form', { id: 8, churchName: 'Biserica Exemplu', churchAddress: 'Localitatea Exemplu, str. Test 1', churchTown: 'Localitatea Exemplu', commitments, leaderTitle: 'Preot', pastorName: 'Ion Pop' }));
    expect(out).toContain('Biserica Exemplu Localitatea Exemplu CERERE');
    expect(out).toContain('ca Biserica Exemplu, Localitatea Exemplu, str. Test 1, să fie autorizată');
    expect(out).toContain('către Biserica Exemplu.');
    expect(out).toContain('Biserica Exemplu păstrează');
    expect(out).toContain('Mă angajez să respect: Regulile bisericii Rânduiala și îndatoririle membrilor bisericii');
    expect(out).toContain('Preot, Ion Pop');
  });

  it('registration form has no commitments block when the church lists none', () => {
    const out = text(render('registration_form', { id: 8, churchName: 'Biserica Exemplu', commitments: [], leaderTitle: 'Pastor' }));
    expect(out).not.toContain('Mă angajez să respect');
    expect(out).toContain('DECLARAȚIE DE CONSIMȚĂMÂNT');
    expect(out).not.toMatch(/Penticostal/);
  });

  it('signature blocks carry the leader title the church uses', () => {
    expect(text(render('member_sheet', { id: 1, leaderTitle: 'Preot', pastorName: 'Ion Pop' }))).toContain('Preot, Ion Pop');
    expect(text(render('certificates/certificate', { signPastor: true, leaderTitle: 'Preot', pastorName: 'Ion Pop', signSecretary: false }))).toContain('Preot, Ion Pop');
    expect(text(render('letters/letter', { signPastor: true, leaderTitle: 'Preot', pastorName: 'Ion Pop', signSecretary: false }))).toContain('Preot, Ion Pop');
  });

  it('registration form renders without a church name', () => {
    const out = text(render('registration_form', { id: 8 }));
    expect(out).not.toContain('undefined');
    expect(out).toContain('ca biserica să fie autorizată');
    expect(out).toContain('către biserica.');
    expect(out).toContain('Biserica păstrează');
    expect(out).not.toContain('Localitatea');
  });

  it('member sheet renders without a logo', () => {
    const html = render('member_sheet', { id: 3, churchName: 'Biserica Exemplu' });
    expect(html).not.toContain('<img');
    expect(text(html)).toContain('Biserica Exemplu');
  });

  it('member sheet shows the configured logo', () => {
    expect(render('member_sheet', { id: 3, churchLogo: 'https://exemplu.ro/logo.png' })).toContain('<img src="https://exemplu.ro/logo.png"');
  });
});
