# Aplicația bisericii

O aplicație web pentru o biserică din România, pe care o instalați pe propriul server. Nu este un serviciu închiriat: datele membrilor rămân la dumneavoastră.

## Ce face

- ține evidența membrilor, a familiilor și a cererilor de înscriere;
- pregătește adeverințe și alte documente pentru membri;
- ajută la programarea slujitorilor și a grupurilor de cântare;
- trimite anunțuri și notificări;
- are un raport pentru secretariat.

Numele bisericii, adresa și sigla se stabilesc la prima pornire, într-un asistent din browser. Aplicația nu presupune o anumită confesiune.

## Pentru cine este

Pentru o biserică care vrea să-și țină singură datele. Instalarea o face o persoană care știe să lucreze cu un server Linux prin terminal; ghidurile explică fiecare pas. Veți avea nevoie de un server (sau de un serviciu Coolify) și de un nume de domeniu.

## Începeți de aici

Ghidul complet, în limba română, este în [docs/guide/README.md](docs/guide/README.md). Acolo găsiți:

- instalarea pe un server nou sau pe unul existent;
- copiile de siguranță și restaurarea;
- actualizarea și revenirea la versiunea anterioară;
- soluții pentru problemele frecvente.

Instalarea din Coolify este descrisă în [deploy/COOLIFY.md](deploy/COOLIFY.md).

Dacă lucrați cu un asistent AI, dați-i [docs/guide/ai/OPERATOR.md](docs/guide/ai/OPERATOR.md): este referința completă, în engleză.

## Imagini și arhitectură

Versiunile se publică ca imagini Docker pentru servere linux/amd64. Un server arm64 se instalează din surse (opțiunea `--from-source` a instalării). Aplicația are un backend (Node.js, Express, TypeScript), un frontend (Next.js) și o bază de date PostgreSQL; Caddy se ocupă de adresa și de certificatul HTTPS.

## Dezvoltare locală

Pentru a porni aplicația pe calculatorul dumneavoastră, cu date fictive, citiți [docs/LOCAL_DEV.md](docs/LOCAL_DEV.md).

## Pentru cine publică versiuni

Pașii de publicare sunt în [docs/RELEASING.md](docs/RELEASING.md). Modificările fiecărei versiuni sunt în [CHANGELOG.md](CHANGELOG.md).
