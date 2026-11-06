/**
 * The words a message uses for the church's leader. A church says «Pastor», «Preot» or «Păstor» in Settings;
 * a message reads «pastorul», «preotul» and so on, so the Romanian definite forms are derived here.
 * With the default title («Pastor» / «Pastori») every form is the one the application always used.
 */
export interface LeaderWords {
  /** Pastor */
  title: string;
  /** pastor */
  lower: string;
  /** Pastori */
  plural: string;
  /** pastori */
  pluralLower: string;
  /** pastorul */
  the: string;
  /** pastorii */
  thePlural: string;
  /** pastorilor: «agenda pastorilor» */
  ofThePlural: string;
  /** pastorului: «al pastorului» */
  ofThe: string;
}

/** What a church calls its leader until it says otherwise */
export const DEFAULT_LEADER_TITLE = 'Pastor';
export const DEFAULT_LEADER_TITLE_PLURAL = 'Pastori';

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function definiteSingular(word: string): string {
  if (word.endsWith('u')) return `${word}l`;
  if (word.endsWith('e')) return `${word}le`;
  if (word.endsWith('ă')) return `${word.slice(0, -1)}a`;
  if (word.endsWith('a')) return `${word}`;
  return `${word}ul`;
}

function genitiveSingular(definite: string): string {
  if (definite.endsWith('ul')) return `${definite}ui`;
  if (definite.endsWith('le')) return `${definite.slice(0, -1)}ui`;
  if (definite.endsWith('a')) return `${definite.slice(0, -1)}ei`;
  return definite;
}

function genitivePlural(word: string): string {
  return word.endsWith('i') || word.endsWith('e') ? `${word}lor` : word;
}

function definitePlural(word: string): string {
  if (word.endsWith('i')) return `${word}i`;
  if (word.endsWith('e')) return `${word}le`;
  return word;
}

/** Inflects the first word only: «Pastor principal» is «pastorul principal», never «pastor principalul» */
function onFirstWord(text: string, inflect: (word: string) => string): string {
  const space = text.indexOf(' ');
  return space < 0 ? inflect(text) : `${inflect(text.slice(0, space))}${text.slice(space)}`;
}

/** «pastor» becomes «pastor principal»; a title that already says «principal» is left alone */
export const withMain = (text: string): string => (/(^|\s)principal(\s|$)/i.test(text) ? text : `${text} principal`);

/**
 * Both terms or neither: a singular without its plural (or the reverse) would mix two vocabularies,
 * so a half-set pair reads as the default.
 */
export function resolveLeaderTerms(title: string | null | undefined, plural: string | null | undefined): { title: string; plural: string } {
  const one = (title ?? '').trim();
  const many = (plural ?? '').trim();
  return one && many ? { title: one, plural: many } : { title: DEFAULT_LEADER_TITLE, plural: DEFAULT_LEADER_TITLE_PLURAL };
}

export function leaderWords(title: string, plural: string): LeaderWords {
  const { title: singular, plural: many } = resolveLeaderTerms(title, plural);
  return {
    title: singular,
    lower: lowerFirst(singular),
    plural: many,
    pluralLower: lowerFirst(many),
    the: onFirstWord(lowerFirst(singular), definiteSingular),
    thePlural: onFirstWord(lowerFirst(many), definitePlural),
    ofThePlural: onFirstWord(lowerFirst(many), genitivePlural),
    ofThe: onFirstWord(lowerFirst(singular), w => genitiveSingular(definiteSingular(w))),
  };
}

export const DEFAULT_LEADER_WORDS: LeaderWords = leaderWords(DEFAULT_LEADER_TITLE, DEFAULT_LEADER_TITLE_PLURAL);

export const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
