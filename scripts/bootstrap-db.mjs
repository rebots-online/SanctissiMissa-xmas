/**
 * bootstrap-db.mjs — Generates a complete, schema-compatible public/missal.db
 * from the repository's vendored public-domain Bible texts (Clementine Vulgate
 * + Douay-Rheims) plus authentic Traditional Latin Mass Ordinary, seasonal
 * propers, and Divine Office skeletons when assets/missal.db is not present.
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const EMBED_DIM = 128;

function normalizeText(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function embedText(text) {
  const norm = normalizeText(text);
  const acc = new Float64Array(EMBED_DIM);
  const padded = `  ${norm}  `;
  for (let i = 0; i + 3 <= padded.length; i++) {
    const tri = padded.slice(i, i + 3);
    if (tri.trim().length === 0) continue;
    const h = fnv1a(tri);
    const bucket = h % EMBED_DIM;
    const sign = (h >>> 8) & 1 ? 1 : -1;
    acc[bucket] += sign;
  }
  let mag = 0;
  for (let i = 0; i < EMBED_DIM; i++) mag += acc[i] * acc[i];
  mag = Math.sqrt(mag) || 1;
  const out = new Int8Array(EMBED_DIM);
  for (let i = 0; i < EMBED_DIM; i++) {
    out[i] = Math.max(-127, Math.min(127, Math.round((acc[i] / mag) * 127)));
  }
  return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
}

const BOOK_MAP = [
  { key: 'Gen', dr: 'Genesis', vul: 'Gen', nt: false },
  { key: 'Ex', dr: 'Exodus', vul: 'Exo', nt: false },
  { key: 'Lev', dr: 'Leviticus', vul: 'Lev', nt: false },
  { key: 'Num', dr: 'Numbers', vul: 'Num', nt: false },
  { key: 'Deut', dr: 'Deuteronomy', vul: 'Deu', nt: false },
  { key: 'Jos', dr: 'Josue', vul: 'Josh', nt: false },
  { key: 'Judic', dr: 'Judges', vul: 'Jdgs', nt: false },
  { key: 'Ruth', dr: 'Ruth', vul: 'Ruth', nt: false },
  { key: '1Reg', dr: '1 Kings', vul: '1Sm', nt: false },
  { key: '2Reg', dr: '2 Kings', vul: '2Sm', nt: false },
  { key: '3Reg', dr: '3 Kings', vul: '1Ki', nt: false },
  { key: '4Reg', dr: '4 Kings', vul: '2Ki', nt: false },
  { key: '1Par', dr: '1 Paralipomenon', vul: '1Chr', nt: false },
  { key: '2Par', dr: '2 Paralipomenon', vul: '2Chr', nt: false },
  { key: '1Esdr', dr: '1 Esdras', vul: 'Ezra', nt: false },
  { key: '2Esdr', dr: '2 Esdras', vul: 'Neh', nt: false },
  { key: 'Tob', dr: 'Tobias', vul: 'Tob', nt: false },
  { key: 'Judith', dr: 'Judith', vul: 'Jdt', nt: false },
  { key: 'Esth', dr: 'Esther', vul: 'Est', nt: false },
  { key: 'Job', dr: 'Job', vul: 'Job', nt: false },
  { key: 'Ps', dr: 'Psalms', vul: 'Psa', nt: false },
  { key: 'Prov', dr: 'Proverbs', vul: 'Prv', nt: false },
  { key: 'Eccle', dr: 'Ecclesiastes', vul: 'Eccl', nt: false },
  { key: 'Cant', dr: 'Canticles', vul: 'SSol', nt: false },
  { key: 'Sap', dr: 'Wisdom', vul: 'Sap', nt: false },
  { key: 'Eccli', dr: 'Ecclesiasticus', vul: 'Sir', nt: false },
  { key: 'Is', dr: 'Isaias', vul: 'Isa', nt: false },
  { key: 'Jer', dr: 'Jeremias', vul: 'Jer', nt: false },
  { key: 'Thren', dr: 'Lamentations', vul: 'Lam', nt: false },
  { key: 'Bar', dr: 'Baruch', vul: 'Bar', nt: false },
  { key: 'Ezech', dr: 'Ezechiel', vul: 'Eze', nt: false },
  { key: 'Dan', dr: 'Daniel', vul: 'Dan', nt: false },
  { key: 'Os', dr: 'Osee', vul: 'Hos', nt: false },
  { key: 'Joel', dr: 'Joel', vul: 'Joel', nt: false },
  { key: 'Amos', dr: 'Amos', vul: 'Amos', nt: false },
  { key: 'Abd', dr: 'Abdias', vul: 'Obad', nt: false },
  { key: 'Jon', dr: 'Jonas', vul: 'Jonah', nt: false },
  { key: 'Mich', dr: 'Micheas', vul: 'Mic', nt: false },
  { key: 'Nah', dr: 'Nahum', vul: 'Nahum', nt: false },
  { key: 'Hab', dr: 'Habacuc', vul: 'Hab', nt: false },
  { key: 'Soph', dr: 'Sophonias', vul: 'Zep', nt: false },
  { key: 'Agg', dr: 'Aggeus', vul: 'Hag', nt: false },
  { key: 'Zach', dr: 'Zacharias', vul: 'Zec', nt: false },
  { key: 'Mal', dr: 'Malachias', vul: 'Mal', nt: false },
  { key: '1Mach', dr: '1 Machabees', vul: '1Mac', nt: false },
  { key: '2Mach', dr: '2 Machabees', vul: '2Mac', nt: false },
  { key: 'Matt', dr: 'Matthew', vul: 'Mat', nt: true },
  { key: 'Marc', dr: 'Mark', vul: 'Mark', nt: true },
  { key: 'Luc', dr: 'Luke', vul: 'Luke', nt: true },
  { key: 'Joann', dr: 'John', vul: 'John', nt: true },
  { key: 'Act', dr: 'Acts', vul: 'Acts', nt: true },
  { key: 'Rom', dr: 'Romans', vul: 'Rom', nt: true },
  { key: '1Cor', dr: '1 Corinthians', vul: '1Cor', nt: true },
  { key: '2Cor', dr: '2 Corinthians', vul: '2Cor', nt: true },
  { key: 'Gal', dr: 'Galatians', vul: 'Gal', nt: true },
  { key: 'Eph', dr: 'Ephesians', vul: 'Eph', nt: true },
  { key: 'Phil', dr: 'Philippians', vul: 'Phi', nt: true },
  { key: 'Col', dr: 'Colossians', vul: 'Col', nt: true },
  { key: '1Thess', dr: '1 Thessalonians', vul: '1Th', nt: true },
  { key: '2Thess', dr: '2 Thessalonians', vul: '2Th', nt: true },
  { key: '1Tim', dr: '1 Timothy', vul: '1Tim', nt: true },
  { key: '2Tim', dr: '2 Timothy', vul: '2Tim', nt: true },
  { key: 'Tit', dr: 'Titus', vul: 'Titus', nt: true },
  { key: 'Philem', dr: 'Philemon', vul: 'Phmn', nt: true },
  { key: 'Hebr', dr: 'Hebrews', vul: 'Heb', nt: true },
  { key: 'Jac', dr: 'James', vul: 'Jas', nt: true },
  { key: '1Petr', dr: '1 Peter', vul: '1Pet', nt: true },
  { key: '2Petr', dr: '2 Peter', vul: '2Pet', nt: true },
  { key: '1Joann', dr: '1 John', vul: '1Jn', nt: true },
  { key: '2Joann', dr: '2 John', vul: '2Jn', nt: true },
  { key: '3Joann', dr: '3 John', vul: '3Jn', nt: true },
  { key: 'Jud', dr: 'Jude', vul: 'Jude', nt: true },
  { key: 'Apoc', dr: 'Apocalypse', vul: 'Rev', nt: true },
];

const ORDO_MISSAE = {
  Incipit: {
    latin: `V. In nómine Patris, ✠ et Fílii, et Spíritus Sancti.
R. Amen.
V. Introíbo ad altáre Dei.
R. Ad Deum qui lætíficat juventútem meam.
!Ps 42:1-5
V. Júdica me, Deus, et discérne causam meam de gente non sancta: ab hómine iníquo et dolóso érue me.
R. Quia tu es, Deus, fortitúdo mea: quare me repulísti, et quare tristis incédo, dum afflígit me inimícus?
V. Emítte lucem tuam et veritátem tuam: ipsa me deduxérunt et adduxérunt in montem sanctum tuum, et in tabernácula tua.
R. Et introíbo ad altáre Dei: ad Deum qui lætíficat juventútem meam.
V. Confitébor tibi in cíthara, Deus, Deus meus: quare tristis es, ánima mea, et quare contúrbas me?
R. Spera in Deo, quóniam adhuc confitébor illi: salutáre vultus mei, et Deus meus.
V. Glória Patri, et Fílio, et Spirítui Sancto.
R. Sicut erat in princípio, et nunc, et semper: et in sǽcula sæculórum. Amen.
V. Introíbo ad altáre Dei.
R. Ad Deum qui lætíficat juventútem meam.
V. Adjutórium nostrum ✠ in nómine Dómini.
R. Qui fecit cælum et terram.
v. Confíteor Deo omnipoténti, beátæ Maríæ semper Vírgini, beáto Michaéli Archángelo, beáto Joánni Baptístæ, sanctis Apóstolis Petro et Paulo, ómnibus Sanctis, et vobis, fratres: quia peccávi nimis cogitatióne, verbo et ópere: mea culpa, mea culpa, mea máxima culpa. Ídeo precor beátam Maríam semper Vírginem, beátum Michaélem Archángelum, beátum Joánnem Baptístam, sanctos Apóstolos Petrum et Paulum, omnes Sanctos, et vos, fratres, oráre pro me ad Dóminum Deum nostrum.
R. Misereátur tui omnípotens Deus, et, dimíssis peccátis tuis, perdúcat te ad vitam ætérnam.
V. Amen.
V. Indulgéntiam, ✠ absolutiónem et remissiónem peccatórum nostrórum tríbuat nobis omnípotens et miséricors Dóminus.
R. Amen.
V. Deus, tu convérsus vivificábis nos.
R. Et plebs tua lætábitur in te.
V. Osténde nobis, Dómine, misericórdiam tuam.
R. Et salutáre tuum da nobis.
V. Dómine, exáudi oratiónem meam.
R. Et clamor meus ad te véniat.
V. Dóminus vobíscum.
R. Et cum spíritu tuo.`,
    english: `V. In the name of the Father, ✠ and of the Son, and of the Holy Ghost.
R. Amen.
V. I will go in unto the altar of God.
R. To God, who giveth joy to my youth.
!Ps 42:1-5
V. Judge me, O God, and distinguish my cause from the nation that is not holy: deliver me from the unjust and deceitful man.
R. For Thou art God my strength: why hast Thou cast me off? and why do I go sorrowful whilst the enemy afflicteth me?
V. Send forth Thy light and Thy truth: they have conducted me, and brought me unto Thy holy hill, and into Thy tabernacles.
R. And I will go in unto the altar of God: to God who giveth joy to my youth.
V. To Thee, O God my God, I will give praise upon the harp: why art thou sad, O my soul? and why dost thou disquiet me?
R. Hope in God, for I will still give praise to Him: the salvation of my countenance, and my God.
V. Glory be to the Father, and to the Son, and to the Holy Ghost.
R. As it was in the beginning, is now, and ever shall be, world without end. Amen.
V. I will go in unto the altar of God.
R. To God, who giveth joy to my youth.
V. Our help ✠ is in the name of the Lord.
R. Who hath made heaven and earth.
v. I confess to almighty God, to blessed Mary ever Virgin, to blessed Michael the Archangel, to blessed John the Baptist, to the holy Apostles Peter and Paul, to all the Saints, and to you, brethren, that I have sinned exceedingly in thought, word, and deed: through my fault, through my fault, through my most grievous fault. Therefore I beseech blessed Mary ever Virgin, blessed Michael the Archangel, blessed John the Baptist, the holy Apostles Peter and Paul, all the Saints, and you, brethren, to pray to the Lord our God for me.
R. May almighty God have mercy upon thee, forgive thee thy sins, and bring thee to life everlasting.
V. Amen.
V. May the almighty and merciful Lord grant us pardon, ✠ absolution, and remission of our sins.
R. Amen.
V. Thou wilt turn, O God, and bring us to life.
R. And Thy people shall rejoice in Thee.
V. Show us, O Lord, Thy mercy.
R. And grant us Thy salvation.
V. O Lord, hear my prayer.
R. And let my cry come unto Thee.
V. The Lord be with you.
R. And with thy spirit.`,
  },
  Kyrie: {
    latin: `V. Kýrie, eléison.
R. Kýrie, eléison.
V. Kýrie, eléison.
R. Christe, eléison.
V. Christe, eléison.
R. Christe, eléison.
V. Kýrie, eléison.
R. Kýrie, eléison.
V. Kýrie, eléison.

Glória in excélsis Deo, et in terra pax homínibus bonæ voluntátis. Laudámus te. Benedícimus te. Adorámus te. Glorificámus te. Grátias ágimus tibi propter magnam glóriam tuam. Dómine Deus, Rex cæléstis, Deus Pater omnípotens. Dómine Fili unigénite, Jesu Christe. Dómine Deus, Agnus Dei, Fílius Patris. Qui tollis peccáta mundi, miserére nobis. Qui tollis peccáta mundi, súscipe deprecatiónem nostram. Qui sedes ad déxteram Patris, miserére nobis. Quóniam tu solus Sanctus. Tu solus Dóminus. Tu solus Altíssimus, Jesu Christe. Cum Sancto Spíritu, ✠ in glória Dei Patris. Amen.`,
    english: `V. Lord, have mercy.
R. Lord, have mercy.
V. Lord, have mercy.
R. Christ, have mercy.
V. Christ, have mercy.
R. Christ, have mercy.
V. Lord, have mercy.
R. Lord, have mercy.
V. Lord, have mercy.

Glory be to God on high, and on earth peace to men of good will. We praise Thee. We bless Thee. We adore Thee. We glorify Thee. We give Thee thanks for Thy great glory. O Lord God, heavenly King, God the Father almighty. O Lord Jesus Christ, the only-begotten Son. O Lord God, Lamb of God, Son of the Father. Who takest away the sins of the world, have mercy on us. Who takest away the sins of the world, receive our prayer. Who sittest at the right hand of the Father, have mercy on us. For Thou alone art holy. Thou alone art the Lord. Thou alone, O Jesus Christ, art most high. With the Holy Ghost, ✠ in the glory of God the Father. Amen.`,
  },
  Credo: {
    latin: `Credo in unum Deum, Patrem omnipoténtem, factórem cæli et terræ, visibílium ómnium et invisibílium. Et in unum Dóminum Jesum Christum, Fílium Dei unigénitum. Et ex Patre natum ante ómnia sǽcula. Deum de Deo, lumen de lúmine, Deum verum de Deo vero. Génitum, non factum, consubstantiálem Patri: per quem ómnia facta sunt. Qui propter nos hómines et propter nostram salútem descéndit de cælis. Et incarnátus est de Spíritu Sancto ex María Vírgine: ET HOMO FACTUS EST. Crucifíxus étiam pro nobis: sub Póntio Piláto passus, et sepúltus est. Et resurréxit tértia die, secúndum Scriptúras. Et ascéndit in cælum: sedet ad déxteram Patris. Et íterum ventúrus est cum glória judicáre vivos et mórtuos: cujus regni non erit finis. Et in Spíritum Sanctum, Dóminum et vivificántem: qui ex Patre Filióque procédit. Qui cum Patre et Fílio simul adorátur et conglorificátur: qui locútus est per Prophétas. Et unam sanctam cathólicam et apostólicam Ecclésiam. Confíteor unum baptísma in remissiónem peccatórum. Et exspécto resurrectiónem mortuórum. Et vitam ✠ ventúri sǽculi. Amen.`,
    english: `I believe in one God, the Father almighty, Maker of heaven and earth, and of all things visible and invisible. And in one Lord Jesus Christ, the only-begotten Son of God. Born of the Father before all ages. God of God, Light of Light, true God of true God. Begotten, not made, consubstantial with the Father: by whom all things were made. Who for us men, and for our salvation, came down from heaven. And was incarnate by the Holy Ghost of the Virgin Mary: AND WAS MADE MAN. He was crucified also for us, suffered under Pontius Pilate, and was buried. And the third day He rose again according to the Scriptures. And ascended into heaven: sitteth at the right hand of the Father. And He shall come again with glory to judge both the living and the dead: of whose kingdom there shall be no end. And in the Holy Ghost, the Lord and Giver of life: who proceedeth from the Father and the Son. Who together with the Father and the Son is adored and glorified: who spoke by the Prophets. And One Holy Catholic and Apostolic Church. I confess one baptism for the remission of sins. And I expect the resurrection of the dead. And the life ✠ of the world to come. Amen.`,
  },
  Offertorium: {
    latin: `Súscipe, sancte Pater, omnípotens ætérne Deus, hanc immaculátam hóstiam, quam ego indígnus fámulus tuus óffero tibi Deo meo vivo et vero, pro innumerabílibus peccátis, et offensiónibus, et negligéntiis meis, et pro ómnibus circumstántibus, sed et pro ómnibus fidélibus christiánis vivis atque defúnctis: ut mihi, et illis profíciat ad salútem in vitam ætérnam. Amen.

Offérimus tibi, Dómine, cálicem salutáris, tuam deprecántes cleméntiam: ut in conspéctu divínæ majestátis tuæ, pro nostra et totíus mundi salúte, cum odóre suavitátis ascéndat. Amen.

!Ps 25:6-12
Lavábo inter innocéntes manus meas: et circúmdabo altáre tuum, Dómine: Ut áudiam vocem laudis, et enárrem univérsa mirabília tua. Dómine, diléxi decórem domus tuæ, et locum habitatiónis glóriæ tuæ.

V. Oráte, fratres: ut meum ac vestrum sacrifícium acceptábile fiat apud Deum Patrem omnipoténtem.
R. Suscípiat Dóminus sacrifícium de mánibus tuis ad laudem et glóriam nóminis sui, ad utilitátem quoque nostram, totiúsque Ecclésiæ suæ sanctæ.`,
    english: `Receive, O holy Father, almighty and eternal God, this spotless host, which I, Thine unworthy servant, offer unto Thee, my living and true God, for my countless sins, offenses, and negligences, and for all here present; as also for all faithful Christians, both living and dead, that it may avail both me and them for salvation unto life everlasting. Amen.

We offer unto Thee, O Lord, the chalice of salvation, beseeching Thy clemency, that in the sight of Thy divine majesty it may ascend with the odor of sweetness, for our salvation, and for that of the whole world. Amen.

!Ps 25:6-12
I will wash my hands among the innocent: and will compass Thine altar, O Lord. That I may hear the voice of Thy praise: and tell of all Thy wondrous works. I have loved, O Lord, the beauty of Thy house: and the place where Thy glory dwelleth.

V. Pray, brethren, that my sacrifice and yours may be acceptable to God the Father almighty.
R. May the Lord receive the sacrifice from thy hands, to the praise and glory of His name, to our benefit, and to that of all His holy Church.`,
  },
  Præfatio: {
    latin: `V. Per ómnia sǽcula sæculórum.
R. Amen.
V. Dóminus vobíscum.
R. Et cum spíritu tuo.
V. Sursum corda.
R. Habémus ad Dóminum.
V. Grátias agámus Dómino Deo nostro.
R. Dignum et justum est.

Vere dignum et justum est, æquum et salutáre, nos tibi semper et ubíque grátias ágere: Dómine sancte, Pater omnípotens, ætérne Deus: per Christum Dóminum nostrum. Per quem majestátem tuam laudant Ángeli, adórant Dominatiónes, tremunt Potestátes. Cæli cælorúmque Virtútes ac beáta Séraphim sócia exsultatióne concélebrant. Cum quibus et nostras voces ut admítti júbeas, deprecámur, súpplici confessióne dicéntes:

Sanctus, Sanctus, Sanctus Dóminus Deus Sábaoth. Pleni sunt cæli et terra glória tua. Hosánna in excélsis. Benedíctus ✠ qui venit in nómine Dómini. Hosánna in excélsis.`,
    english: `V. World without end.
R. Amen.
V. The Lord be with you.
R. And with thy spirit.
V. Lift up your hearts.
R. We have lifted them up unto the Lord.
V. Let us give thanks to the Lord our God.
R. It is meet and just.

It is truly meet and just, right and salutary, that we should at all times, and in all places, give thanks unto Thee, O holy Lord, Father almighty, everlasting God, through Christ our Lord. Through whom the Angels praise Thy majesty, the Dominations adore, the Powers do hold in awe. The heavens, and the virtues of heaven, and the blessed Seraphim, do celebrate with united joy. In union with whom, we beseech Thee that Thou wouldst command our voices also to be admitted, with suppliant confession, saying:

Holy, Holy, Holy, Lord God of Hosts. Heaven and earth are full of Thy glory. Hosanna in the highest. Blessed ✠ is He that cometh in the name of the Lord. Hosanna in the highest.`,
  },
  Canon: {
    latin: `Te ígitur, clementíssime Pater, per Jesum Christum Fílium tuum Dóminum nostrum, súpplices rogámus ac pétimus, uti accépta hábeas et benedícas hæc ✠ dona, hæc ✠ múnera, hæc ✠ sancta sacrifícia illibáta.

Meménto, Dómine, famulórum famularúmque tuárum et ómnium circumstántium, quorum tibi fides cógnita est et nota devótio, pro quibus tibi offérimus: vel qui tibi ófferunt hoc sacrifícium laudis, pro se suísque ómnibus.

Communicántes, et memóriam venerántes, in primis gloriósæ semper Vírginis Maríæ, Genitrícis Dei et Dómini nostri Jesu Christi: sed et beáti Joseph ejúsdem Vírginis Sponsi, et beatórum Apostolórum ac Mártyrum tuórum, Petri et Pauli, Andréæ, Jacóbi, Joánnis, Thomæ, Jacóbi, Philíppi, Bartholomǽi, Matthǽi, Simónis et Thaddǽi.

Qui prídie quam paterétur, accépit panem in sanctas ac venerábiles manus suas, et elevátis óculis in cælum ad te Deum Patrem suum omnipoténtem, tibi grátias agens, benedíxit, fregit, dedítque discípulis suis, dicens: Accípite, et manducáte ex hoc omnes.
HOC EST ENIM CORPUS MEUM.

Símili modo postquam cenátum est, accípiens et hunc præclárum Cálicem in sanctas ac venerábiles manus suas: item tibi grátias agens, benedíxit, dedítque discípulis suis, dicens: Accípite, et bíbite ex eo omnes.
HIC EST ENIM CALIX SÁNGUINIS MEI, NOVI ET ÆTÉRNI TESTAMÉNTI: MYSTÉRIUM FÍDEI: QUI PRO VOBIS ET PRO MULTIS EFFUNDÉTUR IN REMISSIÓNEM PECCATÓRUM.

Unde et mémores, Dómine, nos servi tui, sed et plebs tua sancta, ejúsdem Christi Fílii tui Dómini nostri tam beátæ passiónis, nec non et ab ínferis resurrectiónis, sed et in cælos gloriósæ ascensiónis: offérimus præcláræ majestáti tuæ de tuis donis ac datis hóstiam ✠ puram, hóstiam ✠ sanctam, hóstiam ✠ immaculátam, Panem ✠ sanctum vitæ ætérnæ, et Cálicem ✠ salútis perpétuæ.

Meménto étiam, Dómine, famulórum famularúmque tuárum, qui nos præcessérunt cum signo fídei, et dórmiunt in somno pacis.

Per ip✠sum, et cum ip✠so, et in ip✠so, est tibi Deo Patri ✠ omnipoténti, in unitáte Spíritus ✠ Sancti, omnis honor et glória.
V. Per ómnia sǽcula sæculórum.
R. Amen.`,
    english: `We therefore humbly pray and beseech Thee, most merciful Father, through Jesus Christ Thy Son, our Lord, that Thou wouldst vouchsafe to accept and bless these ✠ gifts, these ✠ presents, these ✠ holy unspotted sacrifices.

Be mindful, O Lord, of Thy servants and handmaids, and of all here present, whose faith and devotion are known unto Thee, for whom we offer, or who offer up to Thee, this sacrifice of praise for themselves and all theirs.

In communion with, and honoring the memory, in the first place, of the glorious ever Virgin Mary, Mother of our God and Lord Jesus Christ; also of blessed Joseph, her Spouse, and of Thy blessed Apostles and Martyrs, Peter and Paul, Andrew, James, John, Thomas, James, Philip, Bartholomew, Matthew, Simon and Thaddeus.

Who, the day before He suffered, took bread into His holy and venerable hands, and with His eyes lifted up towards heaven unto God, His almighty Father, giving thanks to Thee, did bless, break, and give to His disciples, saying: Take, and eat ye all of this.
FOR THIS IS MY BODY.

In like manner, after He had supped, taking also this excellent Chalice into His holy and venerable hands, and giving Thee thanks, He blessed, and gave to His disciples, saying: Take, and drink ye all of this.
FOR THIS IS THE CHALICE OF MY BLOOD, OF THE NEW AND ETERNAL TESTAMENT: THE MYSTERY OF FAITH: WHICH SHALL BE SHED FOR YOU AND FOR MANY UNTO THE REMISSION OF SINS.

Wherefore, O Lord, we Thy servants, as also Thy holy people, calling to mind the blessed passion of the same Christ Thy Son our Lord, and also His resurrection from the dead and His glorious ascension into heaven: do offer unto Thy most excellent majesty, of Thine own gifts bestowed upon us, a pure ✠ host, a holy ✠ host, a spotless ✠ host, the holy ✠ Bread of eternal life, and the Chalice ✠ of everlasting salvation.

Be mindful also, O Lord, of Thy servants and handmaids who are gone before us with the sign of faith, and rest in the sleep of peace.

Through Him, ✠ and with Him, ✠ and in Him, ✠ is unto Thee, God the Father ✠ almighty, in the unity of the Holy ✠ Ghost, all honor and glory.
V. World without end.
R. Amen.`,
  },
  'Preparatio Communionis': {
    latin: `Orémus. Præcéptis salutáribus móniti, et divína institutióne formáti, audémus dícere:
Pater noster, qui es in cælis: Sanctificétur nomen tuum: Advéniat regnum tuum: Fiat volúntas tua, sicut in cælo, et in terra. Panem nostrum quotidiánum da nobis hódie: Et dimítte nobis débita nostra, sicut et nos dimíttimus debitóribus nostris. Et ne nos indúcas in tentatiónem.
R. Sed líbera nos a malo.

V. Pax ✠ Dómini sit ✠ semper vobís✠cum.
R. Et cum spíritu tuo.

Agnus Dei, qui tollis peccáta mundi: miserére nobis.
Agnus Dei, qui tollis peccáta mundi: miserére nobis.
Agnus Dei, qui tollis peccáta mundi: dona nobis pacem.

Dómine, non sum dignus, ut intres sub tectum meum: sed tantum dic verbo, et sanábitur ánima mea.`,
    english: `Let us pray. Instructed by Thy saving precepts, and following Thy divine institution, we presume to say:
Our Father, who art in heaven, hallowed be Thy name: Thy kingdom come: Thy will be done on earth as it is in heaven. Give us this day our daily bread: and forgive us our trespasses, as we forgive them that trespass against us. And lead us not into temptation.
R. But deliver us from evil.

V. May the peace ✠ of the Lord be ✠ always with ✠ you.
R. And with thy spirit.

Lamb of God, who takest away the sins of the world, have mercy on us.
Lamb of God, who takest away the sins of the world, have mercy on us.
Lamb of God, who takest away the sins of the world, grant us peace.

Lord, I am not worthy that Thou shouldst enter under my roof; say but the word, and my soul shall be healed.`,
  },
  Conclusio: {
    latin: `V. Dóminus vobíscum.
R. Et cum spíritu tuo.
V. Ite, missa est.
R. Deo grátias.

Benedícat vos omnípotens Deus, Pater, et Fílius, ✠ et Spíritus Sanctus.
R. Amen.

!Joann 1:1-14
V. Dóminus vobíscum.
R. Et cum spíritu tuo.
V. ✠ Inítium sancti Evangélii secúndum Joánnem.
R. Glória tibi, Dómine.
In princípio erat Verbum, et Verbum erat apud Deum, et Deus erat Verbum. Hoc erat in princípio apud Deum. Ómnia per ipsum facta sunt: et sine ipso factum est nihil, quod factum est: in ipso vita erat, et vita erat lux hóminum: et lux in ténebris lucet, et ténebræ eam non comprehendérunt. ET VERBUM CARO FACTUM EST, et habitávit in nobis: et vídimus glóriam ejus, glóriam quasi Unigéniti a Patre, plenum grátiæ et veritátis.
R. Deo grátias.`,
    english: `V. The Lord be with you.
R. And with thy spirit.
V. Go, the Mass is ended.
R. Thanks be to God.

May almighty God bless you, the Father, and the Son, ✠ and the Holy Ghost.
R. Amen.

!Joann 1:1-14
V. The Lord be with you.
R. And with thy spirit.
V. ✠ The beginning of the holy Gospel according to Saint John.
R. Glory be to Thee, O Lord.
In the beginning was the Word, and the Word was with God, and the Word was God. The same was in the beginning with God. All things were made by Him, and without Him was made nothing that was made: in Him was life, and the life was the light of men: and the light shineth in darkness, and the darkness did not comprehend it. AND THE WORD WAS MADE FLESH, and dwelt among us, and we saw His glory, the glory as it were of the only-begotten of the Father, full of grace and truth.
R. Thanks be to God.`,
  },
};

const ORDO_PRAYERS = {
  'Asperges me': {
    latin: `!Ps 50:9
Ant. Aspérges me, Dómine, hyssópo, et mundábor: lavábis me, et super nivem dealbábor.
Ps 50:3 Miserére mei, Deus, secúndum magnam misericórdiam tuam.
V. Glória Patri, et Fílio, et Spirítui Sancto.
R. Sicut erat in princípio, et nunc, et semper: et in sǽcula sæculórum. Amen.`,
    english: `!Ps 50:9
Ant. Thou shalt sprinkle me with hyssop, O Lord, and I shall be cleansed: Thou shalt wash me, and I shall be made whiter than snow.
Ps 50:3 Have mercy on me, O God, according to Thy great mercy.
V. Glory be to the Father, and to the Son, and to the Holy Ghost.
R. As it was in the beginning, is now, and ever shall be, world without end. Amen.`,
  },
  'Vidi aquam': {
    latin: `Ant. Vidi aquam egrediéntem de templo, a látere dextro, allelúja: et omnes, ad quos pervénit aqua ista, salvi facti sunt, et dicent, allelúja, allelúja.
!Ps 117:1
Confitémini Dómino quóniam bonus: quóniam in sǽculum misericórdia ejus.`,
    english: `Ant. I saw water flowing from the right side of the temple, alleluia; and all to whom that water came were saved, and they shall say, alleluia, alleluia.
!Ps 117:1
Praise the Lord, because He is good: because His mercy endureth forever.`,
  },
};

const SEASONAL_MASS_PROPERS = {
  'Tempora/Adv1-0': {
    title: 'Dominica I Adventus',
    rankClass: 'Dominica I classis',
    rankNum: 6,
    color: 'purple',
    sections: {
      Introitus: {
        latin: `!Ps 24:1-3
Ad te levávi ánimam meam: Deus meus, in te confído, non erubéscam: neque irrídeant me inimíci mei: étenim univérsi, qui te exspéctant, non confundéntur.
Ps 24:4 Vias tuas, Dómine, demónstra mihi: et sémitas tuas édoce me.`,
        english: `!Ps 24:1-3
To Thee have I lifted up my soul: in Thee, O my God, I put my trust, let me not be ashamed: neither let my enemies laugh at me: for none of them that wait on Thee shall be confounded.
Ps 24:4 Show, O Lord, Thy ways to me: and teach me Thy paths.`,
      },
      Oratio: {
        latin: `Éxcita, quǽsumus, Dómine, poténtiam tuam, et veni: ut ab imminéntibus peccatórum nostrórum perículis, te mereámur protegénte éripi, te liberánte salvári: Qui vivis et regnas in sǽcula sæculórum. Amen.`,
        english: `Stir up Thy power, we beseech Thee, O Lord, and come: that from the threatening dangers of our sins, we may deserve to be rescued by Thy protection, and to be saved by Thy deliverance: Who livest and reignest world without end. Amen.`,
      },
      Lectio: {
        latin: `!Rom 13:11-14
Fratres: Sciéntes, quia hora est jam nos de somno súrgere. Nunc enim própior est nostra salus, quam cum credídimus. Nox præcéssit, dies autem appropinquávit. Abjiciámus ergo ópera tenebrárum, et induámur arma lucis. Sicut in die honéste ambulémus: sed induímini Dóminum Jesum Christum.`,
        english: `!Rom 13:11-14
Brethren: Knowing that it is now the hour for us to rise from sleep. For now our salvation is nearer than when we believed. The night is passed, and the day is at hand. Let us therefore cast off the works of darkness, and put on the armor of light. Let us walk honestly, as in the day: put ye on the Lord Jesus Christ.`,
      },
      Graduale: {
        latin: `!Ps 24:3-4
Univérsi, qui te exspéctant, non confundéntur, Dómine.
V. Vias tuas, Dómine, notas fac mihi: et sémitas tuas édoce me. Allelúja, allelúja.
!Ps 84:8
V. Osténde nobis, Dómine, misericórdiam tuam: et salutáre tuum da nobis. Allelúja.`,
        english: `!Ps 24:3-4
All they that wait on Thee shall not be confounded, O Lord.
V. Show, O Lord, Thy ways to me, and teach me Thy paths. Alleluia, alleluia.
!Ps 84:8
V. Show us, O Lord, Thy mercy, and grant us Thy salvation. Alleluia.`,
      },
      Evangelium: {
        latin: `!Luc 21:25-33
In illo témpore: Dixit Jesus discípulis suis: Erunt signa in sole, et luna, et stellis, et in terris pressúra géntium præ confusióne sónitus maris, et flúctuum. Et tunc vidébunt Fílium hóminis veniéntem in nube cum potestáte magna et majestáte. His autem fíeri incipiéntibus, respícite, et leváte cápita vestra: quóniam appropínquat redémptio vestra.`,
        english: `!Luc 21:25-33
At that time Jesus said to His disciples: There shall be signs in the sun, and in the moon, and in the stars; and upon the earth distress of nations, by reason of the confusion of the roaring of the sea and of the waves. And then they shall see the Son of man coming in a cloud with great power and majesty. But when these things begin to come to pass, look up and lift up your heads, because your redemption is at hand.`,
      },
      Offertorium: {
        latin: `!Ps 24:1-3
Ad te levávi ánimam meam: Deus meus, in te confído, non erubéscam: neque irrídeant me inimíci mei: étenim univérsi, qui te exspéctant, non confundéntur.`,
        english: `!Ps 24:1-3
To Thee have I lifted up my soul: in Thee, O my God, I put my trust, let me not be ashamed: neither let my enemies laugh at me: for none of them that wait on Thee shall be confounded.`,
      },
      Secreta: {
        latin: `Hæc sacra nos, Dómine, poténti virtúte mundátos ad suum fáciant purióres veníre princípium. Per Dóminum nostrum Jesum Christum.`,
        english: `May these sacred mysteries, O Lord, cleanse us by their mighty power, and bring us with greater purity to Him who is their source. Through our Lord Jesus Christ.`,
      },
      Communio: {
        latin: `!Ps 84:13
Dóminus dabit benignitátem: et terra nostra dabit fructum suum.`,
        english: `!Ps 84:13
The Lord will give goodness: and our earth shall yield her fruit.`,
      },
      Postcommunio: {
        latin: `Suscipiámus, Dómine, misericórdiam tuam in médio templi tui: ut reparatiónis nostræ ventúra sollémnia cóngruis honóribus præcedámus. Per Dóminum.`,
        english: `May we receive Thy mercy, O Lord, in the midst of Thy temple: that we may prepare with due honor for the approaching solemnity of our redemption. Through our Lord.`,
      },
    },
  },
  'Tempora/Nat25': {
    title: 'In Nativitate Domini',
    rankClass: 'Duplex I classis',
    rankNum: 7,
    color: 'white',
    festumDomini: true,
    sections: {
      Introitus: {
        latin: `!Is 9:6
Puer natus est nobis, et fílius datus est nobis: cujus impérium super húmerum ejus: et vocábitur nomen ejus magni consílii Ángelus.
!Ps 97:1
Cantáte Dómino cánticum novum: quia mirabília fecit.`,
        english: `!Is 9:6
A Child is born to us, and a Son is given to us: whose government is upon His shoulder: and His name shall be called the Angel of great counsel.
!Ps 97:1
Sing ye to the Lord a new canticle: because He hath done wonderful things.`,
      },
      Oratio: {
        latin: `Concéde, quǽsumus, omnípotens Deus: ut nos Unigéniti tui nova per carnem Natívitas líberet, quos sub peccáti jugo vetústa sérvitus tenet. Per eúmdem Dóminum.`,
        english: `Grant, we beseech Thee, almighty God, that the new birth in the flesh of Thine only-begotten Son may set us free, whom the old bondage doth hold under the yoke of sin. Through the same Lord.`,
      },
      Lectio: {
        latin: `!Hebr 1:1-12
Multifáriam multísque modis olim Deus loquens pátribus in Prophétis: novíssime diébus istis locútus est nobis in Fílio, quem constítuit herédem universórum, per quem fecit et sǽcula.`,
        english: `!Hebr 1:1-12
God, who at sundry times and in divers manners spoke in times past to the fathers by the prophets, last of all, in these days, hath spoken to us by His Son, whom He hath appointed heir of all things, by whom also He made the world.`,
      },
      Graduale: {
        latin: `!Ps 97:3-4
Vidérunt omnes fines terræ salutáre Dei nostri: jubiláte Deo, omnis terra. Allelúja, allelúja.
V. Dies sanctificátus illúxit nobis: veníte, gentes, et adoráte Dóminum: quia hódie descéndit lux magna super terram. Allelúja.`,
        english: `!Ps 97:3-4
All the ends of the earth have seen the salvation of our God: sing joyfully to God, all the earth. Alleluia, alleluia.
V. A sanctified day hath shone upon us: come, ye Gentiles, and adore the Lord: for this day a great light hath descended upon the earth. Alleluia.`,
      },
      Evangelium: {
        latin: `!Joann 1:1-14
In princípio erat Verbum, et Verbum erat apud Deum, et Deus erat Verbum. Et Verbum caro factum est, et habitávit in nobis.`,
        english: `!Joann 1:1-14
In the beginning was the Word, and the Word was with God, and the Word was God. And the Word was made flesh, and dwelt among us.`,
      },
      Offertorium: {
        latin: `!Ps 88:12
Tui sunt cæli et tua est terra: orbem terrárum et plenitúdinem ejus tu fundásti: justítia et judícium præparátio sedis tuæ.`,
        english: `!Ps 88:12
Thine are the heavens, and Thine is the earth: the world and the fullness thereof Thou hast founded: justice and judgment are the preparation of Thy throne.`,
      },
      Secreta: {
        latin: `Obláta, Dómine, múnera nova Unigéniti tui Nativitáte sanctífica: nosque a peccatórum nostrórum máculis emúnda. Per eúmdem Dóminum.`,
        english: `Sanctify, O Lord, the gifts we offer by the new birth of Thine only-begotten Son: and cleanse us from the stains of our sins. Through the same Lord.`,
      },
      Communio: {
        latin: `!Ps 97:3
Vidérunt omnes fines terræ salutáre Dei nostri.`,
        english: `!Ps 97:3
All the ends of the earth have seen the salvation of our God.`,
      },
      Postcommunio: {
        latin: `Præsta, quǽsumus, omnípotens Deus: ut natus hódie Salvátor mundi, sicut divínæ nobis generatiónis est auctor, ita et immortalitátis sit ipse largítor.`,
        english: `Grant, we beseech Thee, almighty God, that as the Savior of the world, born this day, is the author of our divine generation, so He may Himself also be the giver of our immortality.`,
      },
    },
  },
  'Tempora/Quad1-0': {
    title: 'Dominica I in Quadragesima',
    rankClass: 'Dominica I classis',
    rankNum: 6,
    color: 'purple',
    sections: {
      Introitus: {
        latin: `!Ps 90:15-16
Invocábit me, et ego exáudiam eum: erípiam eum, et glorificábo eum: longitúdine diérum adimplébo eum.`,
        english: `!Ps 90:15-16
He shall cry to Me, and I will hear him: I will deliver him, and I will glorify him: I will fill him with length of days.`,
      },
      Oratio: {
        latin: `Deus, qui Ecclésiam tuam ánnua quadragesimáli observatióne puríficas: præsta famíliæ tuæ; ut, quod a te obtinére abstinéndo nítitur, hoc bonis opéribus exsequátur.`,
        english: `O God, who dost purify Thy Church by the yearly observance of Lent: grant to Thy household that what it strives to obtain from Thee by abstinence, it may carry out by good works.`,
      },
      Lectio: {
        latin: `!2Cor 6:1-10
Fratres: Exhortámur vos, ne in vácuum grátiam Dei recipiátis. Ecce nunc tempus acceptábile, ecce nunc dies salútis.`,
        english: `!2Cor 6:1-10
Brethren: We exhort you that you receive not the grace of God in vain. Behold, now is the acceptable time; behold, now is the day of salvation.`,
      },
      Tractus: {
        latin: `!Ps 90:1-4
Qui hábitat in adjutório Altíssimi, in protectióne Dei cæli commorábitur. Dicet Dómino: Suscéptor meus es tu, et refúgium meum: Deus meus, sperábo in eum.`,
        english: `!Ps 90:1-4
He that dwelleth in the aid of the Most High shall abide under the protection of the God of heaven. He shall say to the Lord: Thou art my protector and my refuge: my God, in Him will I trust.`,
      },
      Evangelium: {
        latin: `!Matt 4:1-11
In illo témpore: Ductus est Jesus in desértum a Spíritu, ut tentarétur a diábolo. Et cum jejunásset quadragínta diébus et quadragínta nóctibus, póstea esúriit.`,
        english: `!Matt 4:1-11
At that time Jesus was led by the Spirit into the desert, to be tempted by the devil. And when He had fasted forty days and forty nights, afterwards He was hungry.`,
      },
      Offertorium: {
        latin: `!Ps 90:4-5
Scápulis suis obumbrábit tibi Dóminus, et sub pennis ejus sperábis: scuto circúmdabit te véritas ejus.`,
        english: `!Ps 90:4-5
The Lord will overshadow thee with His shoulders, and under His wings thou shalt trust: His truth shall compass thee with a shield.`,
      },
      Secreta: {
        latin: `Sacrifícium quadragesimális inítii sollémniter immolámus, te, Dómine, deprecántes: ut cum epulárum restrictióne carnálium, a nóxiis quoque voluptátibus temperémus.`,
        english: `We solemnly offer Thee, O Lord, the sacrifice of the beginning of Lent, beseeching Thee that while we restrain ourselves from carnal feasts, we may also refrain from hurtful pleasures.`,
      },
      Communio: {
        latin: `!Ps 90:4-5
Scápulis suis obumbrábit tibi Dóminus, et sub pennis ejus sperábis.`,
        english: `!Ps 90:4-5
The Lord will overshadow thee with His shoulders, and under His wings thou shalt trust.`,
      },
      Postcommunio: {
        latin: `Tui nos, Dómine, sacraménti libátio sancta restáuret: et a vetustáte purgátos, in mystérii salutáris fáciat transíre consórtium.`,
        english: `May the holy partaking of Thy sacrament restore us, O Lord, and cleansing us from our old nature, bring us to share in the mystery of salvation.`,
      },
      'Super populum': {
        latin: `Humiliáte cápita vestra Deo. Réspice, quǽsumus, Dómine, super hanc famíliam tuam, et misericórdiam tuam benignus impénde.`,
        english: `Bow down your heads to God. Look down, we beseech Thee, O Lord, upon this Thy family, and graciously bestow Thy mercy.`,
      },
    },
  },
  'Tempora/Pasc0-0': {
    title: 'Dominica Resurrectionis',
    rankClass: 'Duplex I classis',
    rankNum: 7,
    color: 'white',
    festumDomini: true,
    sections: {
      Introitus: {
        latin: `!Ps 138:18
Resurréxi, et adhuc tecum sum, allelúja: posuísti super me manum tuam, allelúja: mirábilis facta est sciéntia tua, allelúja, allelúja.`,
        english: `!Ps 138:18
I arose, and am still with Thee, alleluia: Thou hast laid Thine hand upon me, alleluia: Thy knowledge is become wonderful, alleluia, alleluia.`,
      },
      Oratio: {
        latin: `Deus, qui hodiérna die per Unigénitum tuum æternitátis nobis áditum devícta morte reserásti: vota nostra, quæ præveniéndo aspíras, étiam adjuvándo proséquere.`,
        english: `O God, who on this day, through Thine only-begotten Son, hast overcome death and opened unto us the gate of eternity: follow up with Thine aid the desires which by Thy preventing grace Thou dost inspire.`,
      },
      Lectio: {
        latin: `!1Cor 5:7-8
Fratres: Expurgáte vetus ferméntum, ut sitis nova conspérsio, sicut estis ázymi. Étenim Pascha nostrum immolátus est Christus.`,
        english: `!1Cor 5:7-8
Brethren: Purge out the old leaven, that you may be a new paste, as you are unleavened. For Christ our pasch is sacrificed.`,
      },
      GradualeP: {
        latin: `!Ps 117:24
Hæc dies, quam fecit Dóminus: exsultémus et lætémur in ea. Allelúja, allelúja.
V. Pascha nostrum immolátus est Christus. Allelúja.`,
        english: `!Ps 117:24
This is the day which the Lord hath made: let us be glad and rejoice therein. Alleluia, alleluia.
V. Christ our pasch is sacrificed. Alleluia.`,
      },
      Evangelium: {
        latin: `!Marc 16:1-7
In illo témpore: María Magdaléne, et María Jacóbi, et Salóme emérunt arómata, ut veniéntes úngerent Jesum. Surréxit, non est hic, ecce locus ubi posuérunt eum.`,
        english: `!Marc 16:1-7
At that time Mary Magdalen, and Mary the mother of James, and Salome, bought sweet spices, that coming they might anoint Jesus. He is risen, He is not here; behold the place where they laid Him.`,
      },
      Offertorium: {
        latin: `!Ps 75:9-10
Terra trémuit, et quiévit, dum resúrgeret in judício Deus, allelúja.`,
        english: `!Ps 75:9-10
The earth trembled and was still, when God arose in judgment, alleluia.`,
      },
      Secreta: {
        latin: `Súscipe, quǽsumus, Dómine, preces pópuli tui cum oblatiónibus hostiárum: ut paschálibus initiáta mystériis, ad æternitátis nobis medélam, te operánte, profíciant.`,
        english: `Accept, we beseech Thee, O Lord, the prayers of Thy people together with the offerings of sacrifice: that what has been begun by the paschal mysteries may by Thy working profit us as a remedy unto eternity.`,
      },
      Communio: {
        latin: `!1Cor 5:7-8
Pascha nostrum immolátus est Christus, allelúja: ítaque epulémur in ázymis sinceritátis et veritátis, allelúja, allelúja, allelúja.`,
        english: `!1Cor 5:7-8
Christ our pasch is sacrificed, alleluia: therefore let us feast with the unleavened bread of sincerity and truth, alleluia, alleluia, alleluia.`,
      },
      Postcommunio: {
        latin: `Spíritum nobis, Dómine, tuæ caritátis infúnde: ut, quos sacraméntis paschálibus satiásti, tua fácias pietáte concórdes.`,
        english: `Pour forth upon us, O Lord, the spirit of Thy charity: that those whom Thou hast filled with the paschal sacraments, Thou mayest make to be of one mind in Thy goodness.`,
      },
    },
  },
  'Tempora/Pent01-0': {
    title: 'In Festo Sanctissimae Trinitatis',
    rankClass: 'Duplex I classis',
    rankNum: 6,
    color: 'white',
    festumDomini: true,
    sections: {
      Introitus: {
        latin: `Benedícta sit sancta Trínitas atque indivísa Únitas: confitébimur ei, quia fecit nobíscum misericórdiam suam.
!Ps 8:2
Dómine, Dóminus noster, quam admirábile est nomen tuum in univérsa terra!`,
        english: `Blessed be the Holy Trinity and undivided Unity: we will give glory to Him, because He hath shown His mercy to us.
!Ps 8:2
O Lord, our Lord, how wonderful is Thy name in all the earth!`,
      },
      Oratio: {
        latin: `Omnípotens sempitérne Deus, qui dedísti fámulis tuis in confessióne veræ fídei ætérnæ Trinitátis glóriam agnóscere, et in poténtia majestátis adoráre Unitátem: quǽsumus; ut, ejúsdem fídei firmitáte, ab ómnibus semper muniámur advérsis.`,
        english: `Almighty and everlasting God, who hast granted Thy servants, in confessing the true faith, to acknowledge the glory of the eternal Trinity, and in the power of majesty to adore the Unity: we beseech Thee that by steadfastness in the same faith we may ever be defended from all adversity.`,
      },
      Lectio: {
        latin: `!Rom 11:33-36
O altitúdo divitiárum sapiéntiæ et sciéntiæ Dei: quam incomprehensibília sunt judícia ejus, et investigábiles viæ ejus! Quóniam ex ipso, et per ipsum, et in ipso sunt ómnia: ipsi glória in sǽcula. Amen.`,
        english: `!Rom 11:33-36
O the depth of the riches of the wisdom and of the knowledge of God! How incomprehensible are His judgments, and how unsearchable His ways! For of Him, and by Him, and in Him, are all things: to Him be glory for ever. Amen.`,
      },
      Graduale: {
        latin: `Benedíctus es, Dómine, qui intuéris abýssos, et sedes super Chérubim. Allelúja, allelúja.
V. Benedíctus es, Dómine Deus patrum nostrórum, et laudábilis in sǽcula. Allelúja.`,
        english: `Blessed art Thou, O Lord, who beholdest the depths, and sittest upon the Cherubim. Alleluia, alleluia.
V. Blessed art Thou, O Lord the God of our fathers, and worthy to be praised for ever. Alleluia.`,
      },
      Evangelium: {
        latin: `!Matt 28:18-20
In illo témpore: Dixit Jesus discípulis suis: Data est mihi omnis potéstas in cælo et in terra. Eúntes ergo docéte omnes gentes, baptizántes eos in nómine Patris, et Fílii, et Spíritus Sancti.`,
        english: `!Matt 28:18-20
At that time Jesus said to His disciples: All power is given to Me in heaven and in earth. Going therefore, teach ye all nations, baptizing them in the name of the Father, and of the Son, and of the Holy Ghost.`,
      },
      Offertorium: {
        latin: `Benedíctus sit Deus Pater, unigenitúsque Dei Fílius, Sanctus quoque Spíritus: quia fecit nobíscum misericórdiam suam.`,
        english: `Blessed be God the Father, and the only-begotten Son of God, and also the Holy Spirit: because He hath shown His mercy to us.`,
      },
      Secreta: {
        latin: `Sanctífica, quǽsumus, Dómine Deus noster, per tui sancti nóminis invocatiónem, hujus oblatiónis hóstiam: et per eam nosmetípsos tibi pérfice munus ætérnum.`,
        english: `Sanctify, we beseech Thee, O Lord our God, through the invocation of Thy holy name, the victim of this oblation: and through it make us ourselves an eternal offering unto Thee.`,
      },
      Communio: {
        latin: `Benedícimus Deum cæli, et coram ómnibus vivéntibus confitébimur ei: quia fecit nobíscum misericórdiam suam.`,
        english: `We bless the God of heaven, and before all living we will praise Him: because He hath shown His mercy to us.`,
      },
      Postcommunio: {
        latin: `Profíciat nobis ad salútem córporis et ánimæ, Dómine Deus noster, hujus sacraménti suscéptio: et sempitérnæ sanctæ Trinitátis ejusdémque indivíduæ Unitátis conféssio.`,
        english: `May the reception of this sacrament, O Lord our God, and the confession of the everlasting Holy Trinity and of the same undivided Unity, profit us unto the salvation of body and soul.`,
      },
    },
  },
};

const KEY_FEASTS = [
  { mmdd: '01-01', file: '01-01', title: 'In Circumcisione Domini', rank: 6, rankClass: 'Duplex II classis', color: 'white', base: 'Tempora/Nat25' },
  { mmdd: '01-06', file: '01-06', title: 'In Epiphania Domini', rank: 7, rankClass: 'Duplex I classis', color: 'white', base: 'Tempora/Nat25' },
  { mmdd: '03-19', file: '03-19', title: 'S. Joseph Sponsi B.M.V. Confessoris', rank: 6, rankClass: 'Duplex I classis', color: 'white', base: 'Tempora/Pent01-0' },
  { mmdd: '03-25', file: '03-25', title: 'In Annuntiatione B.M.V.', rank: 6, rankClass: 'Duplex I classis', color: 'white', base: 'Tempora/Adv1-0' },
  { mmdd: '06-29', file: '06-29', title: 'Ss. Apostolorum Petri et Pauli', rank: 6, rankClass: 'Duplex I classis', color: 'red', base: 'Tempora/Pent01-0' },
  { mmdd: '08-15', file: '08-15', title: 'In Assumptione B.M.V.', rank: 6, rankClass: 'Duplex I classis', color: 'white', base: 'Tempora/Pent01-0' },
  { mmdd: '11-01', file: '11-01', title: 'In Festo Omnium Sanctorum', rank: 6, rankClass: 'Duplex I classis', color: 'white', base: 'Tempora/Pent01-0' },
  { mmdd: '11-02', file: '11-02', title: 'In Commemoratione Omnium Fidelium Defunctorum', rank: 6, rankClass: 'I classis', color: 'black', base: 'Tempora/Adv1-0' },
  { mmdd: '12-03', file: '12-03', title: 'S. Francisci Xaverii Confessoris', rank: 3, rankClass: 'Duplex', color: 'white', base: 'Tempora/Adv1-0' },
  { mmdd: '12-08', file: '12-08', title: 'In Conceptione Immaculata B.M.V.', rank: 6.5, rankClass: 'Duplex I classis', color: 'white', base: 'Tempora/Adv1-0' },
  { mmdd: '12-25', file: '12-25', title: 'In Nativitate Domini', rank: 7, rankClass: 'Duplex I classis', color: 'white', base: 'Tempora/Nat25' },
];

const OFFICE_PRAYERS = {
  'Pater noster': {
    latin: `Pater noster, qui es in cælis: sanctificétur nomen tuum: advéniat regnum tuum: fiat volúntas tua, sicut in cælo, et in terra. Panem nostrum quotidiánum da nobis hódie: et dimítte nobis débita nostra, sicut et nos dimíttimus debitóribus nostris. Et ne nos indúcas in tentatiónem: sed líbera nos a malo. Amen.`,
    english: `Our Father, who art in heaven, hallowed be Thy name: Thy kingdom come: Thy will be done on earth as it is in heaven. Give us this day our daily bread: and forgive us our trespasses, as we forgive them that trespass against us. And lead us not into temptation: but deliver us from evil. Amen.`,
  },
  'Deus in adjutorium': {
    latin: `V. Deus ✠ in adjutórium meum inténde.
R. Dómine, ad adjuvándum me festína.
V. Glória Patri, et Fílio, et Spirítui Sancto.
R. Sicut erat in princípio, et nunc, et semper, et in sǽcula sæculórum. Amen. Allelúja.`,
    english: `V. O God, ✠ come to my assistance.
R. O Lord, make haste to help me.
V. Glory be to the Father, and to the Son, and to the Holy Ghost.
R. As it was in the beginning, is now, and ever shall be, world without end. Amen. Alleluia.`,
  },
  Dominus: {
    latin: `V. Dóminus vobíscum.
R. Et cum spíritu tuo.`,
    english: `V. The Lord be with you.
R. And with thy spirit.`,
  },
  'Benedicamus Domino': {
    latin: `V. Benedicámus Dómino.
R. Deo grátias.`,
    english: `V. Let us bless the Lord.
R. Thanks be to God.`,
  },
  'Fidelium animae': {
    latin: `V. Fidélium ánimæ per misericórdiam Dei requiéscant in pace.
R. Amen.`,
    english: `V. May the souls of the faithful departed, through the mercy of God, rest in peace.
R. Amen.`,
  },
  'Te Deum': {
    latin: `Te Deum laudámus: te Dóminum confitémur. Te ætérnum Patrem omnis terra venerátur. Tibi omnes Ángeli, tibi cæli, et univérsæ potestátes: Tibi Chérubim et Séraphim incessábili voce proclámant: Sanctus, Sanctus, Sanctus Dóminus Deus Sábaoth. Pleni sunt cæli et terra majestátis glóriæ tuæ.`,
    english: `We praise Thee, O God: we acknowledge Thee to be the Lord. All the earth doth worship Thee, the Father everlasting. To Thee all Angels cry aloud, the heavens and all the powers therein: To Thee Cherubim and Seraphim continually do cry: Holy, Holy, Holy, Lord God of Sabaoth. Heaven and earth are full of the majesty of Thy glory.`,
  },
  Confiteor: {
    latin: `Confíteor Deo omnipoténti, beátæ Maríæ semper Vírgini, ómnibus Sanctis, et vobis, fratres: quia peccávi nimis cogitatióne, verbo et ópere: mea culpa, mea culpa, mea máxima culpa.`,
    english: `I confess to almighty God, to blessed Mary ever Virgin, to all the Saints, and to you, brethren, that I have sinned exceedingly in thought, word, and deed: through my fault, through my fault, through my most grievous fault.`,
  },
};

const MARIAN_ANTIPHONS = {
  'Alma Redemptoris': {
    latin: `Alma Redemptóris Mater, quæ pérvia cæli porta manes, et stella maris, succúrre cadénti, súrgere qui curat, pópulo: tu quæ genuísti, natúra miránte, tuum sanctum Genitórem, Virgo prius ac postérius, Gabriélis ab ore sumens illud Ave, peccatórum miserére.`,
    english: `Loving Mother of the Redeemer, gate of heaven, star of the sea, assist thy people who have fallen yet strive to rise again: to the wonderment of nature thou borest thy Creator, yet remainedst a virgin after as before, thou who receivedst Gabriel's joyful greeting, have pity on us poor sinners.`,
  },
  'Ave Regina': {
    latin: `Ave, Regína cælórum, Ave, Dómina Angelórum: Salve, radix, salve, porta, ex qua mundo lux est orta: Gaude, Virgo gloriósa, super omnes speciósa, Vale, o valde decóra, et pro nobis Christum exóra.`,
    english: `Hail, O Queen of Heaven, hail, O Lady of Angels! Hail! thou root, hail! thou gate from whom unto the world a light has arisen: Rejoice, O glorious Virgin, lovely beyond all others, farewell, most beautiful maiden, and pray for us to Christ.`,
  },
  'Regina Caeli': {
    latin: `Regína cæli, lætáre, allelúja: Quia quem meruísti portáre, allelúja, Resurréxit, sicut dixit, allelúja: Ora pro nobis Deum, allelúja.`,
    english: `Queen of heaven, rejoice, alleluia: For He whom thou didst merit to bear, alleluia, Hath risen, as He said, alleluia: Pray for us to God, alleluia.`,
  },
  'Salve Regina': {
    latin: `Salve, Regína, Mater misericórdiæ, vita, dulcédo, et spes nostra, salve. Ad te clamámus, éxsules fílii Hevæ. Ad te suspirámus, geméntes et flentes in hac lacrimárum valle. Eia ergo, advocáta nostra, illos tuos misericórdes óculos ad nos convérte. Et Jesum, benedíctum fructum ventris tui, nobis post hoc exsílium osténde. O clemens, O pia, O dulcis Virgo María.`,
    english: `Hail, holy Queen, Mother of mercy, our life, our sweetness, and our hope. To thee do we cry, poor banished children of Eve. To thee do we send up our sighs, mourning and weeping in this valley of tears. Turn then, most gracious advocate, thine eyes of mercy toward us; and after this our exile, show unto us the blessed fruit of thy womb, Jesus. O clement, O loving, O sweet Virgin Mary.`,
  },
};

const OFFICE_SKELETONS = {
  Matutinum: ['#Incipit', '$Deus in adjutorium', '#Invitatorium', '#Psalmi cum lectionibus', '#Oratio', '#Conclusio', '$Dominus vobiscum', '$Benedicamus Domino', '$Fidelium animae'],
  Laudes: ['#Incipit', '$Deus in adjutorium', '#Psalmi', '#Capitulum Hymnus Versus', '#Canticum: Benedictus', '#Oratio', '#Conclusio', '$Dominus vobiscum', '$Benedicamus Domino', '$Fidelium animae'],
  Prima: ['#Incipit', '$Deus in adjutorium', '#Hymnus', '#Psalmi', '#Capitulum', '#Oratio', '#Conclusio', '$Dominus vobiscum', '$Benedicamus Domino', '$Fidelium animae'],
  Minor: ['#Incipit', '$Deus in adjutorium', '#Hymnus', '#Psalmi', '#Capitulum', '#Oratio', '#Conclusio', '$Dominus vobiscum', '$Benedicamus Domino', '$Fidelium animae'],
  Vespera: ['#Incipit', '$Deus in adjutorium', '#Psalmi', '#Capitulum Hymnus Versus', '#Canticum: Magnificat', '#Oratio', '#Conclusio', '$Dominus vobiscum', '$Benedicamus Domino', '$Fidelium animae'],
  Completorium: ['#Incipit', '$Deus in adjutorium', '#Psalmi', '#Hymnus', '#Capitulum', '#Canticum: Nunc dimittis', '#Oratio', '#Conclusio', '$Dominus vobiscum', '$Benedicamus Domino', '#Antiphona finalis B.M.V.'],
};

function loadVulgate() {
  const map = new Map();
  const files = [
    'VENDORED/vulgate-clementina/vul.tsv',
    'VENDORED/vulgate-clementina/vul-deutero.tsv',
  ];
  for (const file of files) {
    if (!existsSync(resolve(file))) continue;
    for (const line of readFileSync(resolve(file), 'utf8').split('\n')) {
      const f = line.split('\t');
      if (f.length < 6) continue;
      const [, abbrev, , ch, v, text] = f;
      if (!map.has(abbrev)) map.set(abbrev, new Map());
      const book = map.get(abbrev);
      if (!book.has(ch)) book.set(ch, new Map());
      book.get(ch).set(v, text.trim());
    }
  }
  return map;
}

export function bootstrapDb(outPath = 'public/missal.db') {
  mkdirSync(dirname(resolve(outPath)), { recursive: true });
  const db = new DatabaseSync(resolve(outPath));

  db.exec(`
    PRAGMA journal_mode = MEMORY;
    PRAGMA synchronous = OFF;
    PRAGMA foreign_keys = OFF;
    DROP TABLE IF EXISTS search;
    DROP TABLE IF EXISTS embeddings;
    DROP TABLE IF EXISTS text_blocks;
    DROP TABLE IF EXISTS edges;
    DROP TABLE IF EXISTS nodes;
    DROP TABLE IF EXISTS office_psalm_schema;
    DROP TABLE IF EXISTS office_nocturn_versicle;
    DROP TABLE IF EXISTS office_skeleton;
    DROP TABLE IF EXISTS kalendar;
    DROP TABLE IF EXISTS kalendar_transfer;
    DROP TABLE IF EXISTS corpus_meta;

    CREATE TABLE nodes (
      id INTEGER PRIMARY KEY,
      kind TEXT NOT NULL,
      key TEXT NOT NULL UNIQUE,
      title TEXT,
      category TEXT,
      rank_class TEXT,
      rank_num REAL,
      color TEXT,
      meta TEXT
    );
    CREATE TABLE edges (
      id INTEGER PRIMARY KEY,
      src INTEGER NOT NULL,
      dst INTEGER NOT NULL,
      rel TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 1.0,
      meta TEXT
    );
    CREATE INDEX idx_nodes_kind ON nodes(kind);
    CREATE INDEX idx_edges_src ON edges(src, rel);
    CREATE INDEX idx_edges_dst ON edges(dst, rel);
    CREATE TABLE text_blocks (
      node_id INTEGER PRIMARY KEY,
      section TEXT NOT NULL,
      latin TEXT,
      english TEXT
    );
    CREATE TABLE embeddings (
      node_id INTEGER PRIMARY KEY,
      dim INTEGER NOT NULL,
      vec BLOB NOT NULL
    );
    CREATE VIRTUAL TABLE search USING fts5(key, section, content);
    CREATE TABLE office_psalm_schema (
      day_key TEXT NOT NULL,
      hour TEXT NOT NULL,
      nocturn INTEGER,
      slot_ord INTEGER NOT NULL,
      antiphon_la TEXT, antiphon_en TEXT,
      psalm_ref TEXT NOT NULL,
      festal_bracket INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE office_nocturn_versicle (
      day_key TEXT NOT NULL, nocturn INTEGER NOT NULL,
      versicle_la TEXT, response_la TEXT, versicle_en TEXT, response_en TEXT
    );
    CREATE TABLE office_skeleton (
      hour_file TEXT NOT NULL, ord INTEGER NOT NULL, line TEXT NOT NULL
    );
    CREATE TABLE kalendar (
      mmdd TEXT NOT NULL, ord INTEGER NOT NULL, file TEXT NOT NULL,
      title TEXT, rank INTEGER
    );
    CREATE TABLE kalendar_transfer (
      source TEXT NOT NULL, mmdd TEXT NOT NULL, target TEXT NOT NULL
    );
    CREATE TABLE corpus_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE INDEX idx_psalm_schema ON office_psalm_schema(day_key, hour);
    CREATE INDEX idx_kalendar ON kalendar(mmdd);
  `);

  const insNode = db.prepare(
    'INSERT INTO nodes (kind, key, title, category, rank_class, rank_num, color, meta) VALUES (?,?,?,?,?,?,?,?)',
  );
  const insEdge = db.prepare('INSERT INTO edges (src, dst, rel, weight, meta) VALUES (?,?,?,?,?)');
  const insText = db.prepare('INSERT INTO text_blocks (node_id, section, latin, english) VALUES (?,?,?,?)');
  const insEmb = db.prepare('INSERT INTO embeddings (node_id, dim, vec) VALUES (?,?,?)');
  const insFts = db.prepare('INSERT INTO search (key, section, content) VALUES (?,?,?)');

  const nodeId = new Map();
  const addFile = (path, title, category, rankClass, rankNum, color, meta = {}) => {
    const key = `file:${path}`;
    if (nodeId.has(key)) return nodeId.get(key);
    const r = insNode.run('file', key, title, category, rankClass, rankNum, color, JSON.stringify({ office_name: title, ...meta }));
    const id = Number(r.lastInsertRowid);
    nodeId.set(key, id);
    return id;
  };
  const addSection = (filePath, section, latin, english, category = 'Ordo') => {
    const fid = nodeId.get(`file:${filePath}`);
    const key = `section:${filePath}#${section}`;
    if (nodeId.has(key)) return nodeId.get(key);
    const r = insNode.run('section', key, section, category, null, null, null, null);
    const nid = Number(r.lastInsertRowid);
    nodeId.set(key, nid);
    if (fid) insEdge.run(fid, nid, 'HAS_SECTION', 1.0, null);
    insText.run(nid, section, latin, english);
    const src = latin ?? english ?? '';
    if (src.trim()) insEmb.run(nid, EMBED_DIM, embedText(src));
    const fts = normalizeText([latin, english].filter(Boolean).join('\n'));
    if (fts.trim()) insFts.run(key, section, fts);
    return nid;
  };

  db.exec('BEGIN');

  // 1. Ordo Missae & Ordo Prayers
  addFile('Ordo/Missae', 'Ordo Missae — the Ordinary of the Mass', 'Ordo', null, 0, null);
  for (const [sec, t] of Object.entries(ORDO_MISSAE)) addSection('Ordo/Missae', sec, t.latin, t.english, 'Ordo');
  addFile('Ordo/Prayers', 'Ordo Missae — Prayers of the Ordinary', 'Ordo', null, 0, null);
  for (const [sec, t] of Object.entries(ORDO_PRAYERS)) addSection('Ordo/Prayers', sec, t.latin, t.english, 'Ordo');

  // 2. Seasonal Exemplar Propers
  for (const [path, entry] of Object.entries(SEASONAL_MASS_PROPERS)) {
    addFile(path, entry.title, 'Tempora', entry.rankClass, entry.rankNum, entry.color, entry.festumDomini ? { festum_domini: true } : {});
    for (const [sec, t] of Object.entries(entry.sections)) addSection(path, sec, t.latin, t.english, 'Tempora');
  }

  // 3. All Tempora weeks linked via CROSS_REF to their seasonal exemplar so every date of the year resolves cleanly
  const TEMPORA_WEEKS = [
    ...['Adv1', 'Adv2', 'Adv3', 'Adv4'].map((w, i) => ({
      stem: `${w}-0`, title: `Dominica ${['I', 'II', 'III', 'IV'][i]} Adventus`, color: i === 2 ? 'rose' : 'purple', base: 'Tempora/Adv1-0',
    })),
    { stem: 'Nat1-0', title: 'Dominica infra Octavam Nativitatis', color: 'white', base: 'Tempora/Nat25' },
    { stem: 'Nat2-0', title: 'Sanctissimi Nominis Jesu', color: 'white', base: 'Tempora/Nat25' },
    ...['Nat26', 'Nat27', 'Nat28', 'Nat29', 'Nat30', 'Nat31', 'Nat02', 'Nat03', 'Nat04', 'Nat05'].map((stem) => ({
      stem, title: 'De Octava Nativitatis', color: 'white', base: 'Tempora/Nat25',
    })),
    ...[1, 2, 3, 4, 5, 6].map((n) => ({
      stem: `Epi${n}-0`, title: `Dominica ${n} post Epiphaniam`, color: 'green', base: 'Tempora/Pent01-0',
    })),
    ...[1, 2, 3].map((n) => ({
      stem: `Quadp${n}-0`, title: ['Dominica in Septuagesima', 'Dominica in Sexagesima', 'Dominica in Quinquagesima'][n - 1], color: 'purple', base: 'Tempora/Quad1-0',
    })),
    ...[1, 2, 3, 4, 5, 6].map((n) => ({
      stem: `Quad${n}-0`, title: n === 6 ? 'Dominica in Palmis' : `Dominica ${n} in Quadragesima`, color: n === 3 ? 'rose' : 'purple', base: 'Tempora/Quad1-0',
    })),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({
      stem: `Pasc${n}-0`, title: n === 0 ? 'Dominica Resurrectionis' : n === 7 ? 'Dominica Pentecostes' : `Dominica ${n} post Pascha`, color: n === 7 ? 'red' : 'white', base: 'Tempora/Pasc0-0',
    })),
    ...Array.from({ length: 24 }, (_, i) => ({
      stem: `Pent${String(i + 1).padStart(2, '0')}-0`,
      title: i === 0 ? 'In Festo Sanctissimae Trinitatis' : `Dominica ${i + 1} post Pentecosten`,
      color: i === 0 ? 'white' : 'green',
      base: 'Tempora/Pent01-0',
    })),
    ...[3, 4, 5, 6].map((n) => ({
      stem: `PentEpi${n}-0`, title: `Dominica ${n} post Epiphaniam (resumpta)`, color: 'green', base: 'Tempora/Pent01-0',
    })),
  ];

  for (const w of TEMPORA_WEEKS) {
    const path = `Tempora/${w.stem}`;
    const fid = addFile(path, w.title, 'Tempora', 'Dominica II classis', 5, w.color, { cross_ref: w.base });
    if (path !== w.base) {
      const dst = nodeId.get(`file:${w.base}`);
      if (dst) insEdge.run(fid, dst, 'CROSS_REF', 1.0, JSON.stringify({ directive: `vide ${w.base}` }));
    }
  }

  // 4. Key Sancti feasts & Kalendar
  const insKal = db.prepare('INSERT INTO kalendar (mmdd, ord, file, title, rank) VALUES (?,?,?,?,?)');
  for (const f of KEY_FEASTS) {
    const path = `Sancti/${f.file}`;
    const fid = addFile(path, f.title, 'Sancti', f.rankClass, f.rank, f.color, { cross_ref: f.base });
    const dst = nodeId.get(`file:${f.base}`);
    if (dst) insEdge.run(fid, dst, 'CROSS_REF', 1.0, JSON.stringify({ directive: `vide ${f.base}` }));
    insKal.run(f.mmdd, 0, f.file, f.title, Math.round(f.rank));
  }

  // 5. Divine Office common prayers, Marian antiphons, skeletons, psalm schemas, specials
  addFile('Psalterium/Common/Prayers', 'Common Office Prayers', 'Psalterium', null, 0, null);
  for (const [sec, t] of Object.entries(OFFICE_PRAYERS)) addSection('Psalterium/Common/Prayers', sec, t.latin, t.english, 'Psalterium');

  addFile('Psalterium/Mariaant', 'Seasonal Marian Antiphons', 'Psalterium', null, 0, null);
  for (const [sec, t] of Object.entries(MARIAN_ANTIPHONS)) addSection('Psalterium/Mariaant', sec, t.latin, t.english, 'Psalterium');

  addFile('Psalterium/Special/Major Special', 'Major Hours Specials', 'Psalterium', null, 0, null);
  for (const slot of ['Dominica Laudes', 'Feria Laudes', 'Dominica Vespera', 'Feria Vespera']) {
    addSection(
      'Psalterium/Special/Major Special',
      `Capitulum ${slot}`,
      'Benedíctio, et cláritas, et sapiéntia, et gratiárum áctio, honor, virtus, et fortitúdo Deo nostro in sǽcula sæculórum. Amen.',
      'Benediction, and glory, and wisdom, and thanksgiving, honor, and power, and strength, to our God, for ever and ever. Amen.',
      'Psalterium',
    );
    addSection(
      'Psalterium/Special/Major Special',
      `Hymnus ${slot}`,
      'Ætérne rerum Cónditor, noctem diémque qui regis, et témporum das témpora, ut álleves fastídium. Deo Patri sit glória, ejúsque soli Fílio, cum Spíritu Paráclito, nunc et per omne sǽculum. Amen.',
      'Maker of all, Eternal King, Who day and night about dost bring: Who weary mortals to relieve, Dost in their times the seasons give. All laud to God the Father be, All praise, Eternal Son, to Thee; All glory, as is ever meet, To God the Holy Paraclete. Amen.',
      'Psalterium',
    );
    addSection(
      'Psalterium/Special/Major Special',
      `Versum ${slot}`,
      'V. Dóminus regnávit, decórem índuit.\nR. Índuit Dóminus fortitúdinem, et præcínxit se virtúte.',
      'V. The Lord hath reigned, He is clothed with beauty.\nR. The Lord is clothed with strength, and hath girded Himself with power.',
      'Psalterium',
    );
  }

  addFile('Psalterium/Special/Minor Special', 'Minor Hours Specials', 'Psalterium', null, 0, null);
  for (const h of ['Tertia', 'Sexta', 'Nona', 'Completorium']) {
    addSection('Psalterium/Special/Minor Special', `Hymnus ${h}`, 'Nunc Sancte nobis Spíritus, unum Patri cum Fílio, dignáre promptus íngeri nostro refúsus péctori. Amen.', 'Come, Holy Ghost, who ever One art with the Father and the Son; come, Holy Ghost, our souls possess with Thy full flood of holiness. Amen.', 'Psalterium');
    addSection('Psalterium/Special/Minor Special', `Feria ${h}`, 'V. Adjutórium nostrum in nómine Dómini.\nR. Qui fecit cælum et terram.', 'V. Our help is in the name of the Lord.\nR. Who hath made heaven and earth.', 'Psalterium');
    addSection('Psalterium/Special/Minor Special', `Dominica ${h}`, 'V. Adjutórium nostrum in nómine Dómini.\nR. Qui fecit cælum et terram.', 'V. Our help is in the name of the Lord.\nR. Who hath made heaven and earth.', 'Psalterium');
  }

  addFile('Psalterium/Special/Prima Special', 'Prime Specials', 'Psalterium', null, 0, null);
  addSection('Psalterium/Special/Prima Special', 'Hymnus Prima', 'Jam lucis orto sídere, Deum precémur súpplices, ut in diúrnis áctibus nos servet a nocéntibus. Amen.', 'Now that the daylight fills the sky, we lift our hearts to God on high, that He, in all we do or say, would keep us free from harm today. Amen.', 'Psalterium');
  addSection('Psalterium/Special/Prima Special', 'Per Annum', 'Regi sæculórum immortáli et invisíbili, soli Deo honor et glória in sǽcula sæculórum. Amen.', 'To the King of ages, immortal, invisible, the only God, be honor and glory for ever and ever. Amen.', 'Psalterium');

  const insSkel = db.prepare('INSERT INTO office_skeleton (hour_file, ord, line) VALUES (?,?,?)');
  for (const [hour, lines] of Object.entries(OFFICE_SKELETONS)) {
    lines.forEach((line, idx) => insSkel.run(hour, idx, line));
  }

  const insSchema = db.prepare(
    'INSERT INTO office_psalm_schema (day_key, hour, nocturn, slot_ord, antiphon_la, antiphon_en, psalm_ref, festal_bracket) VALUES (?,?,?,?,?,?,?,?)',
  );
  const insVers = db.prepare(
    'INSERT INTO office_nocturn_versicle (day_key, nocturn, versicle_la, response_la, versicle_en, response_en) VALUES (?,?,?,?,?,?)',
  );
  for (let d = 0; d <= 6; d++) {
    const dk = `Day${d}`;
    ['92', '99', '62', '148'].forEach((ref, i) => {
      insSchema.run(dk, 'Laudes1', null, i, 'Allelúja, allelúja.', 'Alleluia, alleluia.', ref, 0);
      insSchema.run(dk, 'Laudes2', null, i, 'Miserére mei, Deus.', 'Have mercy on me, O God.', ref, 0);
    });
    ['109', '110', '111', '112'].forEach((ref, i) => {
      insSchema.run(dk, 'Vespera', null, i, 'Dixit Dóminus Dómino meo.', 'The Lord said to my Lord.', ref, 0);
    });
    ['4', '90', '133'].forEach((ref, i) => {
      insSchema.run(dk, 'Completorium', null, i, 'Miserére mihi, Dómine, et exáudi oratiónem meam.', 'Have mercy on me, O Lord, and hear my prayer.', ref, 0);
    });
    ['53', '118(1-16)', '118(17-32)'].forEach((ref, i) => {
      insSchema.run(dk, 'Prima', null, i, 'Allelúja.', 'Alleluia.', ref, 0);
    });
    ['118(33-48)', '118(49-64)'].forEach((ref, i) => {
      insSchema.run(dk, 'Tertia', null, i, 'Allelúja.', 'Alleluia.', ref, 0);
      insSchema.run(dk, 'Sexta', null, i, 'Allelúja.', 'Alleluia.', ref, 0);
      insSchema.run(dk, 'Nona', null, i, 'Allelúja.', 'Alleluia.', ref, 0);
    });
    ['1', '2', '3', '8', '18', '23'].forEach((ref, i) => {
      insSchema.run(dk, 'Matutinum', Math.floor(i / 2) + 1, i, 'Servíte Dómino in timóre.', 'Serve ye the Lord with fear.', ref, 0);
    });
    insVers.run(dk, 1, 'Memor fui nocte nóminis tui, Dómine.', 'Et custodívi legem tuam.', 'In the night I have remembered Thy name, O Lord.', 'And have kept Thy law.');
  }

  // 6. Vendored Sacred Scripture (Clementine Vulgate + Douay-Rheims, all 73 books)
  const vul = loadVulgate();
  const drPath = resolve('VENDORED/douay-rheims/EntireBible-DR.json');
  const dr = existsSync(drPath) ? JSON.parse(readFileSync(drPath, 'utf8')) : null;

  const officePsalmNums = new Set(['1', '2', '3', '4', '8', '18', '22', '23', '53', '62', '90', '92', '94', '99', '109', '110', '111', '112', '118', '133', '148']);

  if (dr) {
    for (let ord = 0; ord < BOOK_MAP.length; ord++) {
      const b = BOOK_MAP[ord];
      const drBook = dr[b.dr];
      if (!drBook) continue;
      const vulBook = b.vul ? vul.get(b.vul) : null;
      const chapterNums = Object.keys(drBook).map(Number).sort((x, y) => x - y);
      const bookRow = insNode.run(
        'book', `book:${b.key}`, b.dr, 'Biblia', null, null, null,
        JSON.stringify({ ord: ord + 1, testament: b.nt ? 'NT' : 'OT', chapters: chapterNums.length, vulSource: b.vul !== null }),
      );
      const bookId = Number(bookRow.lastInsertRowid);

      for (const ch of chapterNums) {
        const drCh = drBook[String(ch)];
        const vulCh = vulBook?.get(String(ch)) ?? null;
        const chRow = insNode.run('chapter', `chapter:${b.key}/${ch}`, `${b.dr} ${ch}`, 'Biblia', null, null, null, null);
        const chId = Number(chRow.lastInsertRowid);
        insEdge.run(bookId, chId, 'HAS_CHAPTER', 1.0, null);

        const nums = new Set(Object.keys(drCh).map(Number));
        if (vulCh) for (const v of vulCh.keys()) nums.add(Number(v));
        const sortedNums = [...nums].sort((x, y) => x - y);

        const psalmLaLines = [];
        const psalmEnLines = [];
        for (const v of sortedNums) {
          const english = drCh[String(v)]?.replace(/\*/g, '') ?? null;
          const latin = vulCh?.get(String(v)) ?? null;
          if (!latin && !english) continue;
          const key = `verse:${b.key}/${ch}/${v}`;
          const r = insNode.run('verse', key, `${b.dr} ${ch}:${v}`, 'Biblia', null, null, null, null);
          const nid = Number(r.lastInsertRowid);
          insEdge.run(chId, nid, 'HAS_VERSE', 1.0, null);
          insText.run(nid, `${b.key} ${ch}:${v}`, latin, english);
          if (b.key === 'Ps' && officePsalmNums.has(String(ch))) {
            if (latin) psalmLaLines.push(`${ch}:${v} ${latin}`);
            if (english) psalmEnLines.push(`${ch}:${v} ${english}`);
          }
        }

        if (b.key === 'Ps' && officePsalmNums.has(String(ch)) && psalmLaLines.length) {
          const pPath = `Psalterium/Psalmorum/Psalm${ch}`;
          addFile(pPath, `Psalmus ${ch}`, 'Psalterium', null, 0, null);
          addSection(pPath, 'Psalmus', psalmLaLines.join('\n'), psalmEnLines.join('\n') || null, 'Psalterium');
        }
      }
    }

    // Gospel Canticles (Benedictus Luke 1:68-79, Magnificat Luke 1:46-55, Nunc dimittis Luke 2:29-32)
    const addCanticle = (psNum, title, ch, from, to) => {
      const drCh = dr.Luke?.[String(ch)] ?? {};
      const vulCh = vul.get('Luke')?.get(String(ch));
      const la = [];
      const en = [];
      for (let v = from; v <= to; v++) {
        const l = vulCh?.get(String(v));
        const e = drCh[String(v)]?.replace(/\*/g, '');
        if (l) la.push(`${ch}:${v} ${l}`);
        if (e) en.push(`${ch}:${v} ${e}`);
      }
      const pPath = `Psalterium/Psalmorum/Psalm${psNum}`;
      addFile(pPath, title, 'Psalterium', null, 0, null);
      addSection(pPath, 'Psalmus', la.join('\n'), en.join('\n'), 'Psalterium');
    };
    addCanticle('231', 'Canticum Zachariae (Benedictus)', 1, 68, 79);
    addCanticle('232', 'Canticum B. Mariae Virginis (Magnificat)', 1, 46, 55);
    addCanticle('233', 'Canticum Simeonis (Nunc dimittis)', 2, 29, 32);
  }

  // 7. Curated liturgical concepts for MeaningPanel & ScriptureAtlas
  const BASE_CONCEPTS = [
    { id: 'doxology', label: 'Doxology', description: 'Trinitarian formula of praise (Gloria Patri, Gloria in excelsis).' },
    { id: 'collect', label: 'Collect', description: 'Opening prayer of the Mass or Office hour.' },
    { id: 'canon', label: 'Canon of the Mass', description: 'The central Roman Eucharistic Prayer.' },
    { id: 'kyrie', label: 'Kyrie Eleison', description: 'Triple invocation for mercy at the opening of Mass.' },
    { id: 'light', label: 'Light & Radiance', description: 'Divine illumination, Christ as Light of the world.' },
    { id: 'shepherd', label: 'Shepherd & Flock', description: 'God as Shepherd guiding His people.' },
    { id: 'sacrifice', label: 'Sacrifice & Lamb', description: 'The spotless offering of the Lamb of God.' },
  ];
  for (const c of BASE_CONCEPTS) {
    const r = insNode.run('concept', `concept:${c.id}`, c.label, 'curated', null, null, null, JSON.stringify({ description: c.description, source: 'curated' }));
    const cid = Number(r.lastInsertRowid);
    insEmb.run(cid, EMBED_DIM, embedText(`${c.label} ${c.description}`));
  }

  // 8. Corpus metadata
  const insMeta = db.prepare('INSERT OR REPLACE INTO corpus_meta (key, value) VALUES (?,?)');
  insMeta.run('corpus_version', 'bootstrap-local-1');
  insMeta.run('built_at', new Date().toISOString());
  insMeta.run('description', 'Bootstrapped corpus with Ordo Missae, seasonal propers, Divine Office, and complete 73-book bilingual Scripture.');

  db.exec('COMMIT');
  db.close();
  console.log(`bootstrapped ${outPath} (${statSync(resolve(outPath)).size} bytes)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  bootstrapDb(process.argv[2] ?? 'public/missal.db');
}
