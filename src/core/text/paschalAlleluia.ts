/**
 * The alleluias of Eastertide, as Divinum Officium adds them when it prints an
 * hour (LanguageTextTools.pm, horas.pl): antiphons, verses and their answers end
 * in one, the short responsories in two, and those the books print in brackets
 * are said in Eastertide and left out of it.
 */

const ALLELUIA = 'all?el[uú][ij]a';
const ENDS_IN_ONE = new RegExp(`${ALLELUIA}\\p{P}?\\)?\\s*$`, 'iu');
const ENDS_IN_TWO = new RegExp(`${ALLELUIA}[,.] ${ALLELUIA}\\p{P}?\\s*$`, 'iu');
const IN_BRACKETS = new RegExp(`\\((${ALLELUIA}[^)]*)\\)`, 'giu');

export type Language = 'latin' | 'english';
const WORD: Record<Language, string> = { latin: 'allelúja', english: 'alleluia' };
const capital = (word: string): string => word[0].toUpperCase() + word.slice(1);

/** Ends a line in one alleluia, unless it already does. */
export function withAlleluia(line: string, language: Language): string {
  return !line.trim() || ENDS_IN_ONE.test(line) ? line : line.replace(/\p{P}?\s*$/u, `, ${WORD[language]}.`);
}

/** Ends an answer in two alleluias and sets the asterisk before them. */
function withTwo(line: string, language: Language): string {
  if (ENDS_IN_TWO.test(line)) return line;
  return line
    .replace(/\s*\*\s*(.)/u, (_, letter: string) => ` ${letter.toLowerCase()}`)
    .replace(/\p{P}?\s*$/u, `, * ${capital(WORD[language])}, ${WORD[language]}.`);
}

/** A verse and its answer. */
export function versicleInEastertide(text: string, language: Language): string {
  return text.split('\n').map((line) => (/^(?:[VR]\.|Ant\.)/.test(line) ? withAlleluia(line, language) : line)).join('\n');
}

/** A short responsory: the answer after its verse is the two alleluias alone. */
export function responsoryInEastertide(text: string, language: Language): string {
  let afterVerse = false;
  return text.split('\n').map((line) => {
    if (/^V\./.test(line)) {
      afterVerse = !/^V\. Glor(?:ia Patri|y be to)|^V\. Glória Patri/.test(line);
      return line;
    }
    if (!/^R\./.test(line)) return line;
    const verse = afterVerse;
    afterVerse = false;
    return verse ? `R. ${capital(WORD[language])}, ${WORD[language]}.` : withTwo(line, language);
  }).join('\n');
}

/** Alleluias printed in brackets are for Eastertide alone. */
export function bracketedAlleluias(text: string, eastertide: boolean): string {
  return text.includes('(') ? text.replace(IN_BRACKETS, eastertide ? '$1' : '').replace(/ +$/gm, '') : text;
}
