/**
 * The privacy policy and the terms a fresh install starts with. Neutral: no denomination and no address
 * of anyone else. `{{church_name}}` and `{{church_email}}` are filled in when a text is served
 * (see legalPlaceholders.ts), so they follow the church's settings. Migration 080 carries a copy of these
 * texts; legalTexts.test.ts checks the two stay equal.
 */
export const PRIVACY_POLICY_TEXT = `# Politica de Confidențialitate

## 1. Introducere

Această Politică de Confidențialitate descrie modul în care {{church_name}} colectează, utilizează și protejează informațiile dumneavoastră personale.

## 2. Date colectate

Colectăm următoarele tipuri de date personale:
- Nume și prenume
- Data nașterii
- Adresa de email
- Număr de telefon
- Adresa poștală
- Informații despre apartenența la biserică

## 3. Scopul colectării datelor

Datele sunt colectate în scopul:
- Gestionării membrilor bisericii
- Comunicării cu membrii
- Generării de adeverințe și certificate
- Organizării activităților bisericii

## 4. Păstrarea datelor

Datele sunt păstrate atât timp cât sunteți membru al bisericii și pentru o perioadă de 5 ani după încetarea calității de membru, pentru scopuri de arhivare și conformitate legală.

## 5. Drepturile dumneavoastră

Aveți următoarele drepturi:
- Dreptul de acces la datele personale
- Dreptul la rectificarea datelor
- Dreptul la ștergerea datelor
- Dreptul la portabilitatea datelor
- Dreptul de a retrage consimțământul

## 6. Securitatea datelor

Implementăm măsuri tehnice și organizatorice pentru protejarea datelor dumneavoastră împotriva accesului neautorizat, pierderii sau distrugerii.

## 7. Cookie-uri

Site-ul utilizează cookie-uri tehnice necesare pentru funcționarea platformei.

## 8. Servicii terțe

Putem folosi servicii terțe pentru:
- Găzduire (hosting)
- Trimitere email-uri

## 9. Contact

Pentru orice întrebări privind confidențialitatea datelor, ne puteți contacta la: {{church_email}}`;

export const TERMS_OF_SERVICE_TEXT = `# Termeni și Condiții

## 1. Acceptarea termenilor

Prin utilizarea acestei platforme, acceptați acești Termeni și Condiții în totalitate.

## 2. Descrierea serviciului

Platforma {{church_name}} este destinată gestionării membrilor bisericii și oferă următoarele funcționalități:
- Autentificare și gestionare cont
- Vizualizare informații personale
- Solicitare adeverințe
- Comunicare cu biserica

## 3. Înregistrare și cont utilizator

Pentru a utiliza platforma, trebuie să:
- Fiți membru al bisericii
- Furnizați informații corecte și actuale
- Păstrați confidențialitatea parolei
- Nu permiteți altor persoane să vă utilizeze contul

## 4. Utilizarea acceptabilă

Vă obligați să:
- Utilizați platforma doar în scopuri legitime
- Nu încercați să accesați neautorizat date ale altor utilizatori
- Nu distribuiți informații false sau înșelătoare
- Nu încălcați drepturile altor utilizatori

## 5. Proprietate intelectuală

Tot conținutul platformei, inclusiv design, cod și documente, este proprietatea bisericii.

## 6. Limitarea răspunderii

Biserica nu este responsabilă pentru:
- Indisponibilitatea temporară a platformei
- Pierderea de date cauzată de probleme tehnice
- Eventualele daune rezultate din utilizarea platformei

## 7. Modificări ale termenilor

Biserica își rezervă dreptul de a modifica acești termeni în orice moment. Utilizatorii vor fi notificați despre modificări.

## 8. Rezilierea contului

Biserica poate suspenda sau șterge contul dumneavoastră în cazul încălcării acestor termeni.

## 9. Legea aplicabilă

Acești termeni sunt guvernați de legislația română.

## 10. Contact

Pentru întrebări despre acești termeni, contactați-ne la: {{church_email}}`;

export const LEGAL_VERSION = '1.0';
