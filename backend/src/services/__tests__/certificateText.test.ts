import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  MISSING_VALUE, certificateValues, isBlankHtml, renderTemplate, sanitizeCertificateHtml, sanitizeTemplateHtml,
} from '../certificateText';

const field = (key: string, label = key) => `<span data-field="${key}">${label}</span>`;
const optional = (html: string) => `<span data-optional="true">${html}</span>`;

/** The texts the migration seeds, in order: transfer, membership, sunday_school, sunday_school_initial (men's, women's). */
const seeded = (() => {
  const sql = fs.readFileSync(path.join(__dirname, '../../../migrations/068_certificate_templates.sql'), 'utf8');
  const bodies = [...sql.matchAll(/\$tpl\$([\s\S]*?)\$tpl\$/g)].map(match => match[1]);
  const pair = (i: number) => ({ male: bodies[i * 2], female: bodies[i * 2 + 1] });
  return { transfer: pair(0), membership: pair(1), sunday_school: pair(2), sunday_school_initial: pair(3) };
})();

const subject = {
  fullName: 'Popescu Andrei',
  birthDate: '1980-03-05',
  memberSince: '2021-02-14',
  baptismDate: '1997-07-01',
  baptismChurch: 'Biserica Exemplu',
  transferToChurch: 'Biserica Exemplu Localitatea Exemplu',
  childName: 'Pop Maria',
  schoolName: 'Școala 1',
  className: 'a III-a',
  churchName: 'Biserica Harului Localitatea Exemplu',
  issuedOn: new Date(2025, 1, 9),
};
const values = certificateValues(subject);

describe('renderTemplate', () => {
  it('fills fields and escapes their values', () => {
    expect(renderTemplate(`<p>Fratele <strong>${field('nume', 'Numele')}</strong>.</p>`, { nume: 'Ion' }))
      .toBe('<p>Fratele <strong>Ion</strong>.</p>');
    expect(renderTemplate(`<p>${field('nume')}</p>`, { nume: '<img src=x onerror=alert(1)>' })).not.toContain('<img');
  });

  it('marks a missing required field instead of hiding it', () => {
    expect(renderTemplate(`<p>la ${field('biserica_transfer')}.</p>`, { biserica_transfer: '' }))
      .toBe(`<p>la ${MISSING_VALUE}.</p>`);
  });

  it('drops optional parts with a missing field, innermost first, and paragraphs left empty', () => {
    const template = `<p>A</p><p>${optional(`Botez ${field('data_botez')}${optional(` în ${field('biserica_botez')}`)}.`)}</p>`;
    expect(renderTemplate(template, { data_botez: '01/07/1997', biserica_botez: 'X' })).toBe('<p>A</p><p>Botez 01/07/1997 în X.</p>');
    expect(renderTemplate(template, { data_botez: '01/07/1997', biserica_botez: '' })).toBe('<p>A</p><p>Botez 01/07/1997.</p>');
    expect(renderTemplate(template, { data_botez: '', biserica_botez: 'X' })).toBe('<p>A</p>');
  });

  it('keeps formatting inside optional parts and drops empty list items', () => {
    const template = `<ul><li>${optional(`<em>${field('a')}</em>`)}</li><li>B</li></ul>`;
    expect(renderTemplate(template, { a: 'x' })).toBe('<ul><li><em>x</em></li><li>B</li></ul>');
    expect(renderTemplate(template, { a: '' })).toBe('<ul><li>B</li></ul>');
  });
});

describe('certificateValues', () => {
  it('reads baptism dates written either way, and keeps other text as written', () => {
    expect(certificateValues({ ...subject, baptismDate: '01.07.1997' }).data_botez).toBe('01/07/1997');
    expect(certificateValues({ ...subject, baptismDate: '1997-07-01' }).data_botez).toBe('01/07/1997');
    expect(certificateValues({ ...subject, baptismDate: 'vara lui 1997' }).data_botez).toBe('vara lui 1997');
    expect(certificateValues({ ...subject, baptismDate: '' }).data_botez).toBe('');
  });
});

describe('seeded templates', () => {
  it('writes the transfer certificate like the paper one', () => {
    const html = renderTemplate(seeded.transfer.male, values);
    expect(html).toContain('fratele <strong>Popescu Andrei</strong> a fost membru în Biserica Harului Localitatea Exemplu în perioada Februarie 2021 - Februarie 2025.');
    expect(html).toContain('A fost botezat în apă în data de 01/07/1997 în Biserica Exemplu.');
    expect(html).toContain('nu a fost pus sub disciplina bisericii');
    expect(html).toContain('a se transfera ca membru de la Biserica Harului Localitatea Exemplu la Biserica Exemplu Localitatea Exemplu.');
  });

  it('has a sister text that keeps „ca membru” for the standing', () => {
    const html = renderTemplate(seeded.transfer.female, certificateValues({ ...subject, fullName: 'Popescu Andreea' }));
    expect(html).toContain('sora <strong>Popescu Andreea</strong> a fost membră');
    expect(html).toContain('A fost botezată');
    expect(html).toContain('pusă sub disciplina');
    expect(html).toContain('a se transfera ca membru de la');
  });

  it('leaves out what is unknown', () => {
    const html = renderTemplate(seeded.transfer.male, certificateValues({ ...subject, memberSince: null, baptismDate: null }));
    expect(html).toContain('până în Februarie 2025.');
    expect(html).not.toContain('botezat');
    const membership = renderTemplate(seeded.membership.female, certificateValues({ ...subject, birthDate: null, memberSince: null }));
    expect(membership).toContain('sora <strong>Popescu Andrei</strong> este membră în Biserica Harului Localitatea Exemplu.</p>');
    expect(membership).toContain('membră activă înregistrată a comunității');
  });

  it('writes the Sunday school texts for a boy and a girl', () => {
    expect(renderTemplate(seeded.sunday_school.male, values)).toContain('<strong>Pop Maria</strong>, elev la <strong>Școala 1</strong> în clasa <strong>a III-a</strong>');
    expect(renderTemplate(seeded.sunday_school_initial.female, values)).toContain('unde este elevă');
  });
});

/** The request texts migration 069 seeds, in the same order as the certificate ones. */
const seededRequests = (() => {
  const sql = fs.readFileSync(path.join(__dirname, '../../../migrations/069_certificate_request_templates.sql'), 'utf8');
  const bodies = [...sql.matchAll(/\$tpl\$([\s\S]*?)\$tpl\$/g)].map(match => match[1]);
  const pair = (i: number) => ({ male: bodies[i * 2], female: bodies[i * 2 + 1] });
  return { transfer: pair(0), membership: pair(1), sunday_school: pair(2), sunday_school_initial: pair(3) };
})();

describe('seeded request templates', () => {
  it('write the transfer request for the applicant, Subsemnatul or Subsemnata', () => {
    const male = renderTemplate(seededRequests.transfer.male, values);
    expect(male).toContain('<strong>CĂTRE COMITETUL Biserica Harului Localitatea Exemplu</strong>');
    expect(male).toContain('Subsemnatul <strong>Popescu Andrei</strong>, prin prezenta solicit transferarea mea de la Biserica Harului Localitatea Exemplu la Biserica Exemplu Localitatea Exemplu.');
    expect(renderTemplate(seededRequests.transfer.female, values)).toContain('Subsemnata <strong>Popescu Andrei</strong>');
  });

  it('agree the membership request and list the child on Sunday school requests', () => {
    expect(renderTemplate(seededRequests.membership.female, values)).toContain('calității mele de membră activă în');
    const school = renderTemplate(seededRequests.sunday_school_initial.male, values);
    expect(school).toContain('<strong>Numele copilului:</strong> Pop Maria');
    expect(school).toContain('<strong>Clasa:</strong> a III-a');
    expect(renderTemplate(seededRequests.sunday_school.female, values)).toContain('Subsemnata');
  });
});

describe('the request PDF layout', () => {
  it('prints the request text, notes, date and signature lines', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../templates/requests/request.html'), 'utf8');
    expect(html).toContain('{{{bodyHtml}}}');
    expect(html).toContain('{{requestDate}}');
    expect(html).toContain('{{#if notes}}');
  });
});

describe('the PDF template', () => {
  it('prints the title, text and signatures it is given, nothing written in', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../templates/certificates/certificate.html'), 'utf8');
    expect(html).toContain('<h1>{{title}}</h1>');
    expect(html).toContain('{{{bodyHtml}}}');
    expect(html).toContain('{{#if signPastor}}');
    expect(html).toContain('{{#if signSecretary}}');
    expect(html).toContain('{{#if showStamp}}');
  });
});

describe('sanitizing', () => {
  it('keeps fields and optional parts in templates, but no other spans or attributes', () => {
    const html = `<p style="text-align:center">${field('nume')}${optional('x')}<span style="color:red">y</span></p>`;
    expect(sanitizeTemplateHtml(html)).toBe(`<p style="text-align:center">${field('nume')}${optional('x')}</p>`);
  });

  it('removes anything that loads or runs from printed text', () => {
    const html = '<p onclick="x()" style="background:url(http://evil)">a<img src="file:///etc/passwd"><script>x()</script><iframe src="http://evil"></iframe><a href="http://evil">l</a></p>';
    expect(sanitizeCertificateHtml(html)).toBe('<p>al</p>');
  });

  it('detects an emptied editor, but not one holding only a field', () => {
    expect(isBlankHtml('<p></p><p><br></p>')).toBe(true);
    expect(isBlankHtml(`<p>${field('nume', '')}</p>`)).toBe(false);
  });
});
