/**
 * The letters of a text and nothing else, so that the app's text and Divinum
 * Officium's can be compared without their markup, accents, headings and rubrics.
 */
export function lettersOf(text) {
  return String(text ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^\s*\((?:[1-4] )?[A-Z][a-zé]+\.? \d[^)\n]*\);?/gm, ' ')
    .split('\n')
    .filter((line) => !/^\s*(?:v\.\s*)?[!_#$&]/.test(line))
    .filter((line) => !/^\s*(?:v\.\s*)?(?:Orémus|Let us pray|Flectámus|Leváte|Let us kneel|Arise)\.?/.test(line))
    .map((line) => line.replace(/^\s*[vr]\.\s*/i, ''))
    .join(' ')
    .replace(/Orémus\.?|Let us pray\.?/g, ' ')
    .replace(/Gl[óo]ria Patri[\s\S]*?Amen\.?|Glory be to the Father[\s\S]*?Amen\.?/g, ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/æ|ǽ/g, 'ae').replace(/œ/g, 'oe').replace(/j/g, 'i')
    .replace(/[^a-z]/g, '')
    .replace(/^(?:oremus|letuspray)|(?:oremus|letuspray)$/g, '');
}
