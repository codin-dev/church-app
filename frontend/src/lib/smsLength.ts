/**
 * How long a text is as an SMS. The provider strips diacritics before sending, so they count as plain
 * letters; one SMS holds 160 characters, a longer text goes out in parts of 153.
 */
export function smsLength(text: string): { characters: number; segments: number } {
  const plain = text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[șş]/g, 's').replace(/[ȘŞ]/g, 'S')
    .replace(/[țţ]/g, 't').replace(/[ȚŢ]/g, 'T');
  const characters = [...plain].length;
  const segments = characters === 0 ? 0 : characters <= 160 ? 1 : Math.ceil(characters / 153);
  return { characters, segments };
}
