import type { CertificateTemplateSeed, LetterTypeSeed, RequestTemplateSeed, Wording } from './types';

// Fields work as in backend/src/services/certificateText.ts: <span data-field="…">, optional parts <span data-optional>
const CHURCH = '<span data-field="biserica">Numele bisericii noastre</span>';
const NAME = '<strong><span data-field="nume">Numele persoanei</span></strong>';
const REQUEST_NAME = '<strong><span data-field="nume">Numele solicitantului</span></strong>';
const CHILD = '<strong><span data-field="nume_copil">Numele copilului</span></strong>';
const SCHOOL = '<strong><span data-field="scoala">Școala</span></strong>';
const CLASS = '<strong><span data-field="clasa">Clasa</span></strong>';
const TRANSFER_TO = '<span data-field="biserica_transfer">Biserica la care se transferă</span>';
const ADDRESSEE = '<strong><span data-field="nume">Numele destinatarului</span></strong>';
const REQUEST_HEADER = `<p style="text-align:center"><strong>CĂTRE COMITETUL ${CHURCH}</strong></p>`;

const m = (male: boolean, man: string, woman: string) => (male ? man : woman);

function baptismLine(w: Wording, male: boolean): string {
  const done = m(male, 'botezat', 'botezată');
  return `<p><span data-optional="true">${w.baptism(male).replace('botezat', done)} <span data-field="data_botez">Data botezului</span><span data-optional="true"> în <span data-field="biserica_botez">Biserica botezului</span></span>.</span></p>`;
}

function transfer(w: Wording, male: boolean): string {
  const member = m(male, 'membru', 'membră');
  return `<p>Prin prezenta adeverim că ${w.person(male)} ${NAME} a fost ${member} în ${CHURCH} <span data-field="perioada">Perioada de membru</span>.</p>`
    + baptismLine(w, male)
    + `<p>${w.standing(male, CHURCH)}</p>`
    + `<p>Se eliberează această adeverință pentru a se transfera ca membru de la ${CHURCH} la ${TRANSFER_TO}.</p>`;
}

function membership(w: Wording, male: boolean): string {
  return `<p>Prin prezenta adeverim că ${w.person(male)} ${NAME}<span data-optional="true">, ${m(male, 'născut', 'născută')} la data de <span data-field="data_nasterii">Data nașterii</span>,</span> este ${m(male, 'membru', 'membră')} în ${CHURCH}<span data-optional="true"> din <span data-field="membru_din">Membru din (luna și anul)</span></span>.</p>`
    + baptismLine(w, male)
    + `<p>${w.participation(male)}</p>`
    + '<p>Prezenta adeverință se eliberează pentru a-i servi la nevoie și este valabilă 6 (șase) luni de la data emiterii.</p>';
}

function sundaySchool(male: boolean, initial: boolean): string {
  const pupil = m(male, 'elev', 'elevă');
  const intro = `<p>Se adeverește prin prezenta că ${CHILD}, ${pupil} la ${SCHOOL} în clasa ${CLASS}, participă în mod activ la cursurile de Religie care au loc la <strong>${CHURCH}</strong>.</p>`;
  const request = initial ? 'Eliberăm prezenta adeverință la cererea părinților,' : 'La solicitarea părinților, eliberăm prezenta adeverință';
  return `${intro}<p>${request} pentru a-i servi la unitatea de învățământ unde este ${pupil}, în vederea completării situației școlare la materia RELIGIE.</p>`;
}

const CERTIFICATE_TITLE = 'ADEVERINȚĂ';

export function certificateTemplates(w: Wording): CertificateTemplateSeed[] {
  const seed = (certificateType: string, bodyMale: string, bodyFemale: string, signPastor: boolean): CertificateTemplateSeed =>
    ({ certificateType, title: CERTIFICATE_TITLE, bodyMale, bodyFemale, signPastor, signSecretary: true });
  return [
    seed('transfer', transfer(w, true), transfer(w, false), true),
    seed('membership', membership(w, true), membership(w, false), true),
    seed('sunday_school', sundaySchool(true, false), sundaySchool(false, false), false),
    seed('sunday_school_initial', sundaySchool(true, true), sundaySchool(false, true), false),
  ];
}

function childRows(): string {
  return '<p><strong>Numele copilului:</strong> <span data-field="nume_copil">Numele copilului</span></p>'
    + '<p><strong>Școala:</strong> <span data-field="scoala">Școala</span></p>'
    + '<p><strong>Clasa:</strong> <span data-field="clasa">Clasa</span></p>';
}

function requestBody(type: string, w: Wording, male: boolean): string {
  const subject = `<p>${m(male, 'Subsemnatul', 'Subsemnata')} ${REQUEST_NAME}, prin prezenta solicit`;
  switch (type) {
    case 'transfer':
      return `${REQUEST_HEADER}${subject} transferarea mea de la ${CHURCH} la ${TRANSFER_TO}.</p><p>Motivul transferării este personal.</p><p>${w.rulesClause}</p>`;
    case 'membership':
      return `${REQUEST_HEADER}${subject} emiterea unei adeverințe de confirmare a calității mele de ${m(male, 'membru activ', 'membră activă')} în ${CHURCH}.</p><p>Am nevoie de acest document în scopuri administrative.</p>`;
    case 'sunday_school':
      return `${REQUEST_HEADER}${subject} emiterea unei adeverințe pentru participarea copilului meu la ${w.childrenProgramme}.</p>${childRows()}<p>Adeverința este necesară pentru înscrierea copilului la disciplina „Religie” în cadrul școlii publice.</p>`;
    default:
      return `${REQUEST_HEADER}${subject} emiterea unei adeverințe pentru înscrierea copilului meu la disciplina „Religie” în cadrul școlii publice.</p>${childRows()}<p>Solicit adeverința inițială, fără includerea notelor de la ${w.childrenProgramme}.</p>`;
  }
}

export function requestTemplates(w: Wording): RequestTemplateSeed[] {
  return ['transfer', 'membership', 'sunday_school', 'sunday_school_initial'].map(certificateType => ({
    certificateType, bodyMale: requestBody(certificateType, w, true), bodyFemale: requestBody(certificateType, w, false),
  }));
}

function informingLetter(w: Wording, male: boolean): string {
  const member = m(male, 'membru', 'membră');
  return `<p>${w.greeting(male)} ${ADDRESSEE},</p><p>${w.letterOpening}</p>`
    + `<p>${w.letterRules} Înainte de a lua orice hotărâre privind evidența membrilor, dorim să aflăm de la dumneavoastră cum doriți să continuați:</p>`
    + `<ul><li>${w.letterReturn};</li><li>să vă transferați la o altă biserică (vă vom elibera adeverința de transfer);</li><li>să vă retrageți din calitatea de ${member} (retragerea se comunică în scris).</li></ul>`
    + `<p>Vă rugăm să ne răspundeți în termen de 30 de zile de la primirea acestei scrisori, în scris sau într-o discuție ${w.letterContact}. Dacă nu vom primi niciun răspuns, comitetul bisericii va hotărî cu privire la calitatea dumneavoastră de ${member}.</p>`
    + `<p>${w.letterClosing}</p>`;
}

export function letterTypes(w: Wording): LetterTypeSeed[] {
  return [{
    name: 'Scrisoare de informare',
    title: 'SCRISOARE DE INFORMARE',
    bodyMale: informingLetter(w, true),
    bodyFemale: informingLetter(w, false),
    bodyNeutral: null,
    signPastor: true,
    signSecretary: true,
    showStamp: true,
  }];
}
