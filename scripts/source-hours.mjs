/**
 * How a line of the Divine Office is compared: by its first letters alone, so that
 * accents, i or j, capitals and the marks before a line make no difference.
 * Used by scripts/build-source-hours.mjs and tests/sourceHours.test.ts.
 */

/** The hours compared, by the source's name and the app's. */
export const HOURS = {
  Matutinum: 'matutinum', Laudes: 'laudes', Prima: 'prima', Tertia: 'tertia', Sexta: 'sexta', Nona: 'nona', Vespera: 'vesperae', Completorium: 'completorium',
};

/** The names of the Hebrew letters over Psalm 118 and the Lamentations: the app sets them in brackets, the source in red or before the words. */
const NAMES = 'Aleph|Beth|Ghimel|Daleth|He|Vav|Zai|Heth|Teth|Joth|Caph|Lamed|Mem|Nun|Samech|Ain|Phe|Sade|Coph|Res|Sin|Thau';
const HEBREW = new RegExp(`^(\\s*(?:[\\d:]+[a-z]?)?\\s*)\\(?(?:${NAMES})[.)]+\\s*`, 'i');

const letters = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/æ|œ|ae|oe/g, 'e').replace(/j/g, 'i').replace(/[^a-z]/g, '').replace(/ll/g, 'l');

/** A line's first 22 letters; '' for a line of five letters or fewer, or of "Oremus" alone. */
const opening = (text) => {
  const all = letters(text);
  return all.length > 5 && all !== 'oremus' ? all.slice(0, 22) : '';
};

/**
 * The Latin lines of one finished page of the source, in order, without its red directions
 * and the Martyrology. Of the invitatory only the antiphon and the Gloria are kept: the
 * source has a wording of Psalm 94 there that the corpus lacks.
 */
export function linesOfPage(html) {
  const out = [];
  for (const [, cell] of html.matchAll(/<TD [^>]*ID='[A-Za-z]+\d+'>([\s\S]*?)<\/TD>/g)) {
    if (/Martyrologium/.test(cell.slice(0, 300))) continue;
    const text = cell
      .replace(/<DIV[\s\S]*?<\/DIV>/g, '')
      .replace(/\n/g, ' ')
      // The large first letter of a prayer is red too, but is part of it.
      .replace(/<FONT[^>]*><B><I>([^<]{1,2})<\/I><\/B><\/FONT>/g, '$1');
    const invitatory = /Invitatorium/.test(cell.slice(0, 300));
    for (const line of text.split(/<br\s*\/?>/i)) {
      if (invitatory && !/^\s*(?:Ant\.|[℣℟]|V\.|R\.)/.test(line.replace(/<[^>]*>/g, ''))) continue;
      const found = opening(line
        .replace(/<FONT[^>]*(?:red|SIZE='-1')[^>]*>.*?<\/FONT>/g, ' ')
        .replace(/<span[^>]*>.*?<\/span>/g, ' ')
        .replace(/<[^>]*>/g, '')
        .replace(/&\w+;/g, ' ')
        .replace(HEBREW, '$1')
        .replace(/\(\d+[a-z]?\)/g, ''));
      if (found) out.push(found);
    }
  }
  return out;
}

/** The Latin lines of one text of the app, without headings, directions and lines all in brackets. */
export function linesOfText(text) {
  return text.split('\n').filter((line) => !/^!|^\s*\(.*\)\s*$/.test(line)).map((line) => opening(line
    .replace(HEBREW, '$1')
    .replace(/\((?:fit reverentia|sequens versus|bow head)[^)]*\)/gi, '')
    .replace(/\/:.*?:\//g, '')
    .replace(/^[\d:]+[a-z]?(?:-\d+[a-z]?)? /, '')
    .replace(/^\s*(?:R\.\s?br|[vVrR]|Ant|Benedictio|Absolutio)\.\s*/, '')
    .replace(/\(\d+[a-z]?\)/g, ''))).filter(Boolean);
}
