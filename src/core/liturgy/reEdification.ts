/** Offline Mass teaching. A reason must be supported by the selected Mass,
 * its existing specials rules, or positive evidence in rendered texts. */
import type { DayInfo } from '../data/types.ts';
import {
  credoOmit, gloriaOmissionReason, introiboOmit, lastGospelOmit,
  massSpecialsContextFromDay, type GloriaOmissionReason, type MassSpecialsContext,
} from './massSpecials.ts';
import { MASS_ORDO, stripStations, stationAnchorFor, type Station } from '../model/massOrdo.ts';

export type LiturgicalTopic = 'gloria' | 'credo' | 'alleluia' | 'iudica' | 'gloria-patri' | 'ite' | 'ultimum-evangelium' | 'commemorations' | 'color';
export type LiturgicalExplanation = {
  topic: LiturgicalTopic;
  label: string;
  state: 'omitted' | 'substituted' | 'context';
  message: string;
  rule: string;
  significance: string;
  reference: string;
  anchor: string;
};

/** Text is after the existing Mass specials have run; raw text is separate. */
export interface LiturgicalEvidence {
  anchors: ReadonlySet<string>;
  textOf: (anchor: string) => string | null | undefined;
  rawTextOf?: (anchor: string) => string | null | undefined;
  rule?: string;
  solemn?: boolean;
}

export function gloriaExplanation(reason: GloriaOmissionReason): LiturgicalExplanation {
  return {
    topic: 'gloria', label: 'Gloria', state: 'omitted', message: reason.message, anchor: 'ordo:Kyrie',
    rule: 'The Gloria in excelsis Deo is the festive hymn of praise sung after the Kyrie. Its use follows the Mass formulary and the character of the day, rather than the season alone. It is normally prescribed on feasts and on Sundays outside Advent, Septuagesima and Lent, and in Masses corresponding to an Office in which the Te Deum is said at Matins. It is omitted in the temporal Masses of Advent, Septuagesima and Lent, in ordinary ferias and penitential vigils, and in Requiem Masses. A feast or other prescribed formulary may call for the Gloria even during a penitential season. At the Mass of the Lord’s Supper on Holy Thursday and at the Easter Vigil it is sung; special and votive Masses follow their own rubrics.',
    significance: 'In penitential times, withholding this festive hymn expresses preparation and longing for the feast. In Masses for the dead, it suits the character of prayer for the departed. It does not remove the prayer or forbid praising God. The shorter Gloria Patri is a distinct doxology (formula of praise to the Trinity) with its own rules.',
    reference: '1962 Roman Missal — General Rubrics: the Gloria in excelsis; Ritus servandus, IV.',
  };
}

function credoReason(ctx: MassSpecialsContext): string | null {
  if (!credoOmit(ctx)) return null;
  if (ctx.requiem) return 'The Creed is omitted in Masses for the dead.';
  if (/no Credo/i.test(ctx.rule)) return 'The selected Mass expressly prescribes omission of the Creed.';
  if (!ctx.winnerPath) return null;
  if (/Vigil/i.test(ctx.rule + ctx.winnerPath)) return 'The selected vigil does not prescribe the Creed.';
  if (/Sancti\//i.test(ctx.winnerPath)) return 'This feast does not meet the Creed’s prescribed rank or formulary conditions.';
  return 'The selected weekday Mass does not prescribe the Creed.';
}

const prayerText = (text: string | null | undefined) =>
  (text ?? '').split('\n').filter(line => line.trim() && !/^[!#&@]/.test(line.trim())).join('\n');
const normalized = (text: string | null | undefined) => prayerText(text).normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').toLowerCase();
const doxology = /\bgloria patri\b|\bglory (?:be )?to the father\b/i;
const requiescant = /\brequiescant in pace\b|\bmay they rest in peace\b/i;
const ite = /\bite,? missa est\b|\bgo,? the mass is ended\b/i;
const colors: Record<string, { name: string; description: string }> = {
  white: { name: 'White', description: 'joy, glory and purity; used in many celebrations of Our Lord, Our Lady and non-martyr saints' },
  red: { name: 'Red', description: 'the Holy Ghost’s fire and the blood of martyrdom; used on Pentecost and specified feasts' },
  green: { name: 'Green', description: 'hope and growth; commonly used in the Sundays and ferias after Epiphany and Pentecost' },
  purple: { name: 'Violet', description: 'penance and preparation; used in prescribed seasons, vigils and penitential Masses' },
  rose: { name: 'Rose', description: 'joy amid penitence; permitted for Gaudete and Laetare Sundays' },
  black: { name: 'Black', description: 'mourning and prayer for the departed; used for prescribed Masses of the Dead' },
};

export function resolveLiturgicalExplanations(day: DayInfo, evidence: LiturgicalEvidence): LiturgicalExplanation[] {
  const ctx = massSpecialsContextFromDay(day, { rule: evidence.rule, solemn: evidence.solemn });
  const out: LiturgicalExplanation[] = [];
  const has = (anchor: string) => evidence.anchors.has(anchor);
  const text = (anchor: string) => normalized(evidence.textOf(anchor));
  const add = (explanation: LiturgicalExplanation) => out.push(explanation);
  const gloria = gloriaOmissionReason(ctx);
  if (gloria && has('ordo:Kyrie')) add(gloriaExplanation(gloria));

  const credo = credoReason(ctx);
  if (credo && has('ordo:Credo')) add({
    topic: 'credo', label: 'Credo', state: 'omitted', message: credo, anchor: 'ordo:Credo',
    rule: 'In the 1962 Missal the Creed is prescribed on Sundays and specified feasts or solemn celebrations. Other Masses, including ordinary ferias and Masses for the dead, generally omit it. Feasts, octaves and specially prescribed formularies have their own rules; the omission is not a general rule for every Mass in a penitential season.',
    significance: 'The Creed is the solemn profession of the Church’s faith. Its omission does not make the Mass less an expression of that faith.',
    reference: '1962 Roman Missal — General Rubrics: the Creed; Ritus servandus, VI.',
  });
  if (has('ordo:Incipit') && introiboOmit(ctx)) add({
    topic: 'iudica', label: 'Iudica me', state: 'omitted', anchor: 'ordo:Incipit',
    message: ctx.requiem ? 'Psalm 42 is omitted in Masses for the dead.' : 'Psalm 42 is omitted in this Passiontide temporal Mass.',
    rule: 'Psalm 42 (Iudica me) in the prayers at the foot of the altar is omitted in Masses for the dead and prescribed Passiontide temporal Masses. The other prayers at the foot of the altar are distinct and may remain. Special rites can have their own opening.',
    significance: 'Withholding this psalm of confident approach to the altar helps express mourning or the solemn contemplation of the Passion.',
    reference: '1962 Roman Missal — Ritus servandus, III: the beginning of Mass.',
  });

  const alleluiaStation = MASS_ORDO.find(s => s.id === 'alleluia')!;
  // The Tract must be positively present AND the selected Alleluia actually
  // absent. A missing section or season alone cannot prove substitution.
  if (has('Tractus') && text('Tractus').trim() && !stationAnchorFor(alleluiaStation, new Set(evidence.anchors), anchor => prayerText(evidence.textOf(anchor)))) add({
    topic: 'alleluia', label: 'Alleluia', state: 'substituted', anchor: 'Tractus',
    message: 'The selected chant is the Tract in place of the Alleluia.',
    rule: 'From Septuagesima through Lent, the Alleluia is withheld and a Tract is used when prescribed. Some vigils and Masses of the dead also have a Tract; the actual formulary determines the chant. Not every weekday has a Tract.',
    significance: 'The Tract is a contemplative sequence of psalm verses; it replaces the joyful Alleluia acclamation without preventing prayer or praise.',
    reference: '1962 Roman Missal — General Rubrics: the chants between the Epistle and Gospel; Ritus servandus, VI.',
  });

  for (const anchor of ['Introitus', has('ordo:Incensatio 2') ? 'ordo:Incensatio 2' : 'ordo:Offertorium']) {
    if (!has(anchor)) continue;
    const raw = normalized(evidence.rawTextOf?.(anchor));
    const rendered = text(anchor);
    const where = anchor === 'Introitus' ? 'Introit' : 'Lavabo';
    const present = doxology.test(rendered);
    // Evidence of removal from a selected, unfiltered text plus the known
    // Requiem/Passiontide condition, not the mere absence of a doxology.
    const removed = !present && doxology.test(raw) && introiboOmit(ctx);
    if (!present && !removed) continue;
    add({
      topic: 'gloria-patri', label: 'Gloria Patri', anchor, state: removed ? 'omitted' : 'context',
      message: removed ? `The Gloria Patri at the ${where} is omitted in this ${ctx.requiem ? 'Mass for the dead' : 'Passiontide temporal Mass'}.` : `The ${where} includes the shorter doxology.`,
      rule: 'The Gloria Patri at the Introit and Lavabo is normally said, but omitted in Masses for the dead and prescribed Passiontide temporal Masses. It is distinct from the Greater Doxology, Gloria in excelsis Deo, after the Kyrie.',
      significance: 'A doxology is a formula of praise; this shorter doxology gives glory to the Father, Son and Holy Ghost; its omission emphasizes the solemn character of the specified rite.',
      reference: '1962 Roman Missal — Ritus servandus, IV (Introit) and VII (Offertory/Lavabo).',
    });
  }

  if (has('ordo:Conclusio') && ctx.requiem && requiescant.test(text('ordo:Conclusio')) && !ite.test(text('ordo:Conclusio'))) add({
    topic: 'ite', label: 'Dismissal', state: 'substituted', anchor: 'ordo:Conclusio',
    message: 'Requiescant in pace is the dismissal in this Mass for the dead.',
    rule: 'Ite, missa est is the ordinary dismissal in the 1962 Missal. Requiescant in pace replaces it in Masses for the dead; Benedicamus Domino is used in specified circumstances, including when a procession follows. The Easter octave adds the prescribed Alleluias.',
    significance: 'The dismissal of a Requiem becomes a prayer for the departed rather than the usual formula of sending forth.',
    reference: '1962 Roman Missal — Ritus servandus, XII: the end of Mass.',
  });
  if (has('ordo:Conclusio') && lastGospelOmit(ctx)) add({
    topic: 'ultimum-evangelium', label: 'Last Gospel', state: 'omitted', anchor: 'ordo:Conclusio',
    message: 'The selected Mass expressly prescribes omission of the Last Gospel.',
    rule: 'The Last Gospel is ordinarily the prologue of St John; prescribed special celebrations or circumstances omit it. Masses for the dead do not universally omit the Last Gospel.',
    significance: 'The usual final reading recalls the Incarnation. Its prescribed absence does not remove the Gospel already proclaimed in the Mass.',
    reference: '1962 Roman Missal — General Rubrics: the Last Gospel; Ritus servandus, XII.',
  });

  if (day.commemorations.length) add({
    topic: 'commemorations', label: 'Commemorations', state: 'context', anchor: 'Oratio',
    message: `This day commemorates ${day.commemorations.map(c => c.title ?? c.key).join('; ')}.`,
    rule: 'The rubrics of occurrence and precedence determine the principal celebration and which other celebrations may be commemorated. A prescribed commemoration adds its prayers without replacing the principal Mass.',
    significance: 'The Church can honor more than one celebration while retaining a single principal liturgical observance. Only the commemorations actually selected for this day are named here.',
    reference: '1962 Roman Missal — General Rubrics: occurrence, precedence and commemorations.',
  });
  const color = colors[String(day.color).toLowerCase()];
  if (color) {
    const celebration = day.feastName ?? day.winner?.title ?? day.season;
    add({
      topic: 'color', label: 'Liturgical color', state: 'context', anchor: 'Introitus',
      message: `${color.name} is the selected liturgical color for ${celebration}.`,
      rule: 'The color of vestments follows the prescribed Mass and its rubrics, including the celebration, season and special rites. The calendar’s selected color is shown here, not a claim that the season alone determines it.',
      significance: `${color.name} traditionally signifies ${color.description}.`,
      reference: '1962 Roman Missal — General Rubrics: the colors of vestments.',
    });
  }
  return out;
}

/** A teaching button replaces only a genuinely omitted/substituted stop.
 * Context teaching is adjacent to the active navigation control instead. */
export function stationExplanations(explanations: readonly LiturgicalExplanation[], stationId: string): LiturgicalExplanation[] {
  return explanations.filter(e =>
    e.topic === stationId ||
    (e.topic === 'gloria-patri' && (e.anchor === 'Introitus' ? stationId === 'introitus' : stationId === 'lavabo'))
  );
}
export function replacesStation(explanation: LiturgicalExplanation): boolean {
  // Ite and the Lavabo/Introit still have actual rendered content to navigate.
  return ['gloria', 'credo', 'iudica', 'alleluia', 'ultimum-evangelium'].includes(explanation.topic) && explanation.state !== 'context';
}
export function teachingForStation(explanations: readonly LiturgicalExplanation[], stationId: string): LiturgicalExplanation | undefined {
  return stationExplanations(explanations, stationId).find(replacesStation);
}

export function teachingStripStations(season: DayInfo['season'], explanations: readonly LiturgicalExplanation[]): Station[] {
  const stops = stripStations(season);
  for (const e of explanations) {
    if (e.topic === 'commemorations' || e.topic === 'color') continue;
    // Show the omitted Alleluia in its canonical spot, and the Dismissal
    // whenever its real Requiem substitution is being explained.
    const id = e.topic === 'gloria-patri' ? e.anchor === 'Introitus' ? 'introitus' : 'lavabo' : e.topic;
    if (stops.some(s => s.id === id)) continue;
    const station = MASS_ORDO.find(s => s.id === id);
    if (!station) continue;
    const order = MASS_ORDO.indexOf(station);
    const at = stops.findIndex(s => MASS_ORDO.indexOf(s) > order);
    stops.splice(at < 0 ? stops.length : at, 0, station);
  }
  return stops;
}
