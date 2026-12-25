#!/usr/bin/env node
/**
 * Builds canonical EditionContent v1 JSON packages for all 5 launch editions:
 *   - C002 haydock-commentary-en (free permanently — mirrored verbatim from included.json)
 *   - C004 confessions-en (St. Augustine, E. B. Pusey 1838, Public Domain)
 *   - C031 imitation-of-christ-en (Thomas à Kempis, William Benham, Public Domain)
 *   - C032 introduction-to-the-devout-life-en (St. Francis de Sales, pre-1923, Public Domain)
 *   - C052 true-devotion-to-the-blessed-virgin-en (St. Louis de Montfort, Fr. Faber 1863, Public Domain)
 *
 * Writes:
 *   - services/bookstore/data/packages/<editionId>.json
 *   - services/bookstore/data/catalog.json
 *   - updates sha256 & byteLength in content/library/editions.json
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PACKAGES_DIR = resolve(ROOT, 'services/bookstore/data/packages');
const CATALOG_OUT = resolve(ROOT, 'services/bookstore/data/catalog.json');
const EDITIONS_PATH = resolve(ROOT, 'content/library/editions.json');
const INCLUDED_PATH = resolve(ROOT, 'content/library/included.json');
const BUNDLES_PATH = resolve(ROOT, 'content/library/bundles.json');
const OFFERS_PATH = resolve(ROOT, 'content/library/offers.json');

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

const includedDoc = JSON.parse(readFileSync(INCLUDED_PATH, 'utf8'));
const haydockEntry = includedDoc.editions.find((e) => e.editionId === 'haydock-commentary-en');
if (!haydockEntry) {
  throw new Error('Missing haydock-commentary-en in content/library/included.json');
}

const LAUNCH_CONTENTS = [
  haydockEntry.content,
  {
    schemaVersion: 1,
    editionId: 'confessions-en',
    workId: 'work-c004',
    catalogueId: 'C004',
    title: 'Confessions',
    author: 'St. Augustine (E. B. Pusey translation)',
    version: '1.0.0',
    language: 'la-en',
    provenance: 'Public domain — E. B. Pusey translation (1838), Project Gutenberg #3296.',
    rightsSummary: 'Public domain in the United States and worldwide (author d. 430; translator d. 1882).',
    sections: [
      {
        id: 'book-1-invocation',
        title: 'Book I — The Restless Heart',
        subtitle: 'Chapters I–V · Invocation of the Eternal God',
        blocks: [
          {
            id: 'c004-b1-1',
            heading: 'Chapter I',
            latin: 'Magnus es, Domine, et laudabilis valde: magna virtus tua, et sapientiae tuae non est numerus. Fecisti nos ad te, et inquietum est cor nostrum, donec requiescat in te.',
            text: 'Great art Thou, O Lord, and greatly to be praised; great is Thy power, and Thy wisdom infinite. And Thee would man praise; man, but a particle of Thy creation; man, that bears about him his mortality, the witness of his sin, the witness that Thou resistest the proud: yet would man praise Thee; he, but a particle of Thy creation. Thou awakest us to delight in Thy praise; for Thou madest us for Thyself, and our heart is restless, until it repose in Thee.',
            citation: 'Confessions I, 1 (Ps. 144:3; 146:5)',
          },
          {
            id: 'c004-b1-2',
            heading: 'Chapter II',
            latin: 'Et quomodo invocabo Deum meum, Deum et Dominum meum, quoniam utique in me ipsum eum vocabo, cum invocabo eum?',
            text: 'And how shall I call upon my God, my God and Lord, since, when I call for Him, I shall be calling Him to myself? And what room is there within me, whither my God can come into me? Whither can God come into me, God who made heaven and earth? Is there, indeed, O Lord my God, aught in me that can contain Thee? Do then heaven and earth, which Thou hast made, and wherein Thou hast made me, contain Thee?',
            citation: 'Confessions I, 2',
          },
          {
            id: 'c004-b1-3',
            heading: 'Chapter V',
            latin: 'Quis mihi dabit acquiescere in te? Quis dabit mihi, ut venias in cor meum et inebries illud?',
            text: 'Who shall enable me to find rest in Thee? Who will grant that Thou mayest come into my heart, and inebriate it, that I may forget my ills, and embrace Thee, my sole good? What art Thou to me? In Thy pity, teach me to utter it. Narrow is the mansion of my soul; enlarge Thou it, that Thou mayest enter in. It is ruinous; repair Thou it. It has that within which must offend Thine eyes; I confess and know it. But who shall cleanse it? Or to whom should I cry, save Thee? Lord, cleanse me from my secret faults, and spare Thy servant from the power of the enemy.',
            citation: 'Confessions I, 5 (Ps. 18:13)',
          },
        ],
      },
      {
        id: 'book-8-conversion',
        title: 'Book VIII — Tolle, Lege',
        subtitle: 'Chapters VIII–XII · The Garden at Milan',
        blocks: [
          {
            id: 'c004-b8-1',
            heading: 'Chapter XI',
            latin: 'Dicebam enim apud me intus: Ecce modo fiat, modo fiat. Et cum verbo iam ibam in placitum.',
            text: 'I said within myself: Be it done now, be it done now. And as I spake, I all but enacted it: I all but did it, and did it not: yet sunk not back to my former state, but kept my stand hard by, and took breath. And I essayed again, and wanted somewhat less of it, and somewhat less, and all but touched and laid hold of it; and yet came not at it, nor touched nor laid hold of it; hesitating to die to death and to live to life.',
            citation: 'Confessions VIII, 11',
          },
          {
            id: 'c004-b8-2',
            heading: 'Chapter XII',
            latin: 'Et ecce audio vocem de vicina domo cum cantu dicentis et crebro repetentis, quasi pueri an puellae, nescio: Tolle lege, tolle lege.',
            text: 'So was I speaking and weeping in the most bitter contrition of my heart, when, lo! I heard from a neighbouring house a voice, as of boy or girl, I know not, chanting, and oft repeating, "Take up and read; Take up and read." Instantly, my countenance altered, I began to think most intently whether children were wont in any kind of play to sing such words: nor could I remember ever to have heard the like. So checking the torrent of my tears, I arose; interpreting it to be no other than a command from God to open the book, and read the first chapter I should find.',
            citation: 'Confessions VIII, 12 (Rom. 13:13–14)',
          },
          {
            id: 'c004-b8-3',
            heading: 'Chapter XII (continued)',
            text: 'I seized, opened, and in silence read that section on which my eyes first fell: Not in rioting and drunkenness, not in chambering and wantonness, not in strife and envying; but put ye on the Lord Jesus Christ, and make not provision for the flesh, in concupiscence. No further would I read; nor needed I: for instantly at the end of this sentence, by a light as it were of serenity infused into my heart, all the darkness of doubt vanished away.',
            citation: 'Confessions VIII, 12',
          },
        ],
      },
      {
        id: 'book-9-ostia',
        title: 'Book IX — Vision at Ostia & St. Monica',
        subtitle: 'Chapters X–XIII · Eternity and Remembrance at the Altar',
        blocks: [
          {
            id: 'c004-b9-1',
            heading: 'Chapter X — The Ascent at Ostia',
            text: 'The day now approaching whereon she was to depart this life, it came to pass that she and I stood alone, leaning in a certain window, which looked into the garden of the house where we now lay, at Ostia. We were discoursing then together, alone, very sweetly; and forgetting those things which are behind, and reaching forth unto those things which are before, we were enquiring between ourselves in the presence of the Truth, which Thou art, of what sort the eternal life of the saints was to be, which eye hath not seen, nor ear heard, nor hath it entered into the heart of man.',
            citation: 'Confessions IX, 10 (1 Cor. 2:9)',
          },
          {
            id: 'c004-b9-2',
            heading: 'Chapter XI — Monica’s Last Request',
            latin: 'Ponite hoc corpus ubicumque: nihil vos eius cura conturbet; tantum illud vos rogo, ut ad Domini altare memineritis mei, ubiubi fueritis.',
            text: 'Lay this body anywhere; let not the care for that any way disquiet you: this only I request, that you would remember me at the Lord’s altar, wherever you be. And having delivered this sentiment in what words she could, she held her peace, being exercised by her growing sickness.',
            citation: 'Confessions IX, 11',
          },
        ],
      },
      {
        id: 'book-10-late-have-i-loved-thee',
        title: 'Book X — Late Have I Loved Thee',
        subtitle: 'Chapters XXVII–XXIX · Beauty Ever Ancient, Ever New',
        blocks: [
          {
            id: 'c004-b10-1',
            heading: 'Chapter XXVII',
            latin: 'Sero te amavi, pulchritudo tam antiqua et tam nova, sero te amavi! Et ecce intus eras et ego foris, et ibi te quaerebam.',
            text: 'Too late loved I Thee, O Thou Beauty of ancient days, yet ever new! too late I loved Thee! And behold, Thou wert within, and I abroad, and there I searched for Thee; deformed I, plunging amid those fair forms which Thou hadst made. Thou wert with me, but I was not with Thee. Things held me far from Thee, which, unless they were in Thee, were not at all.',
            citation: 'Confessions X, 27',
          },
          {
            id: 'c004-b10-2',
            heading: 'Chapter XXVII (continued)',
            text: 'Thou calledst, and shoutedst, and burstest my deafness. Thou flashedst, shonest, and scatteredst my blindness. Thou breathedst odours, and I drew in breath and panted for Thee. I tasted, and hunger and thirst. Thou touchedst me, and I burned for Thy peace.',
            citation: 'Confessions X, 27',
          },
          {
            id: 'c004-b10-3',
            heading: 'Chapter XXIX',
            latin: 'Da quod iubes et iube quod vis.',
            text: 'My whole hope is only in Thy exceeding great mercy. Give what Thou enjoinest, and enjoin what Thou wilt. Thou enjoinest us continency; and when I knew, saith one, that no man can be continent, except God give it, this also was a part of wisdom to know whose gift she is. By continency verily are we bound up and brought back into One, whence we were dissipated into many.',
            citation: 'Confessions X, 29',
          },
        ],
      },
    ],
  },
  {
    schemaVersion: 1,
    editionId: 'imitation-of-christ-en',
    workId: 'work-c031',
    catalogueId: 'C031',
    title: 'Imitation of Christ',
    author: 'Thomas à Kempis; William Benham, translator',
    version: '1.0.0',
    language: 'la-en',
    provenance: 'Public domain — William Benham classic English text (Project Gutenberg #1653).',
    rightsSummary: 'Public domain worldwide (author d. 1471; Benham translation published 1874).',
    sections: [
      {
        id: 'book-1-admonitions',
        title: 'Book I — Admonitions Profitable for the Spiritual Life',
        subtitle: 'Chapters I–III · Imitating Christ & True Humility',
        blocks: [
          {
            id: 'c031-b1-1',
            heading: 'Chapter I — Of the Imitation of Christ, and of Contempt of the World',
            latin: 'Qui sequitur me, non ambulat in tenebris, dicit Dominus.',
            text: '"He that followeth Me walketh not in darkness," saith the Lord. These are the words of Christ; and they teach us how far we must imitate His life and character, if we seek true illumination, and deliverance from all blindness of heart. Let it be our most earnest study, therefore, to dwell upon the life of Jesus Christ.',
            citation: 'Imitation I, 1 (Jn. 8:12)',
          },
          {
            id: 'c031-b1-2',
            heading: 'Chapter I (continued)',
            text: 'What doth it profit thee to enter into deep discussion concerning the Holy Trinity, if thou lack humility, and be thus displeasing to the Trinity? For verily it is not deep words that make a man holy and upright; it is a good life which maketh a man dear to God. I had rather feel compunction than be able to define it.',
            citation: 'Imitation I, 1',
          },
          {
            id: 'c031-b1-3',
            heading: 'Chapter II — Of Thinking Humbly of Oneself',
            text: 'Every man naturally desireth knowledge; but what availeth knowledge without the fear of God? Surely, an humble husbandman that serveth God is better than a proud philosopher who, neglecting himself, is occupied in studying the course of the heavens. Whoso knoweth himself, is lowly in his own eyes, and delighteth not in the praises of men.',
            citation: 'Imitation I, 2',
          },
        ],
      },
      {
        id: 'book-2-interior-life',
        title: 'Book II — Admonitions Concerning Inward Things',
        subtitle: 'Chapters I & XII · The Kingdom Within & The Royal Way of the Holy Cross',
        blocks: [
          {
            id: 'c031-b2-1',
            heading: 'Chapter I — Of the Inward Life',
            latin: 'Regnum Dei intra vos est, dicit Dominus.',
            text: '"The kingdom of God is within you," saith the Lord. Turn thee with thy whole heart unto the Lord, and forsake this miserable world, and thy soul shall find rest. Learn to despise outward things, and to give thyself to things inward, and thou shalt perceive the kingdom of God to be come in thee.',
            citation: 'Imitation II, 1 (Lk. 17:21)',
          },
          {
            id: 'c031-b2-2',
            heading: 'Chapter XII — Of the Royal Way of the Holy Cross',
            latin: 'In cruce salus, in cruce vita, in cruce protectio ab hostibus.',
            text: 'In the Cross is salvation; in the Cross is life; in the Cross is protection from enemies. In the Cross is infusion of heavenly sweetness; in the Cross is strength of mind; in the Cross is joy of spirit; in the Cross is height of virtue; in the Cross is perfection of holiness. There is no salvation of the soul, nor hope of eternal life, save in the Cross. Take up thy Cross, therefore, and follow Jesus, and thou shalt go into life everlasting.',
            citation: 'Imitation II, 12',
          },
        ],
      },
      {
        id: 'book-3-internal-consolation',
        title: 'Book III — Of Internal Consolation',
        subtitle: 'Chapters I–V · Speaking Inwardly to the Faithful Soul',
        blocks: [
          {
            id: 'c031-b3-1',
            heading: 'Chapter I — Of Christ Speaking Inwardly',
            latin: 'Audiam quid loquatur in me Dominus Deus.',
            text: 'I will hearken what the Lord God will say in me. Blessed is the soul which heareth the Lord speaking within her, and receiveth from His mouth the word of consolation. Blessed are the ears that gladly receive the pulses of the divine whisper, and give no heed to the many whisperings of this world.',
            citation: 'Imitation III, 1 (Ps. 84:9)',
          },
          {
            id: 'c031-b3-2',
            heading: 'Chapter V — Of the Wonderful Effect of Divine Love',
            text: 'Love is a great thing, yea, altogether a great good; by itself it maketh light everything that is heavy, and beareth evenly all that is uneven. For it carrieth a burden which is no burden, and maketh everything that is bitter sweet and savoury. The noble love of Jesus impelleth a man to do great things, and stirreth him up to be always longing for what is more perfect.',
            citation: 'Imitation III, 5',
          },
        ],
      },
      {
        id: 'book-4-blessed-sacrament',
        title: 'Book IV — Concerning the Sacrament of the Altar',
        subtitle: 'Chapters I–II · Reverence and Devotion at Holy Mass',
        blocks: [
          {
            id: 'c031-b4-1',
            heading: 'Chapter I — With How Great Reverence Christ Ought to Be Received',
            latin: 'Venite ad me omnes qui laboratis et onerati estis, et ego reficiam vos.',
            text: '"Come unto Me, all ye that labour and are heavy laden, and I will refresh you," saith the Lord. "The bread that I will give is My flesh, which I will give for the life of the world." "Take, eat; this is My body, which is given for you: this do in remembrance of Me." These are Thy words, O Christ, the everlasting Truth, though not uttered at one time, nor written in one and the selfsame place.',
            citation: 'Imitation IV, 1 (Mt. 11:28; Jn. 6:52; 1 Cor. 11:24)',
          },
          {
            id: 'c031-b4-2',
            heading: 'Chapter II — That the Great Goodness and Love of God Is Exhibited in This Sacrament',
            text: 'Trusting in Thy goodness and great mercy, O Lord, I draw near, a sick man to the Healer, hungry and thirsty to the Fountain of life, needy to the King of heaven, a servant to my Lord, a creature to the Creator, a desolate soul to my merciful Comforter. Behold, Thou art the Saint of saints, and I the scum of sinners; yet Thou inclinest Thyself unto me, who am not worthy so much as to look up unto Thee.',
            citation: 'Imitation IV, 2',
          },
        ],
      },
    ],
  },
  {
    schemaVersion: 1,
    editionId: 'introduction-to-the-devout-life-en',
    workId: 'work-c032',
    catalogueId: 'C032',
    title: 'Introduction to the Devout Life',
    author: 'Francis de Sales',
    version: '1.0.0',
    language: 'en',
    provenance: 'Public domain — classic pre-1923 English translation.',
    rightsSummary: 'Public domain worldwide (author d. 1622; pre-1923 English translation).',
    sections: [
      {
        id: 'part-1-true-devotion',
        title: 'Part I — Counsels for Bringing the Soul to True Devotion',
        subtitle: 'Chapters I–III · Devotion Adapted to Every State of Life',
        blocks: [
          {
            id: 'c032-p1-1',
            heading: 'Chapter I — Description of True Devotion',
            text: 'You aspire to devotion, dearest Philothea, because, being a Christian, you know that it is a virtue exceedingly pleasing to the Divine Majesty. True and living devotion presupposes the love of God; indeed, it is nothing else than a true love of God—yet not every kind of love. Charity conducts us to God as our sovereign good; devotion adds to charity a promptitude, agility, and vivacity by which we do good works carefully, frequently, and readily.',
            citation: 'Introduction to the Devout Life I, 1',
          },
          {
            id: 'c032-p1-2',
            heading: 'Chapter III — Devotion Is Suitable to Every Vocation and Profession',
            text: 'When God created the world, He commanded each tree to bring forth fruit after its kind; and even so He bids Christians—the living trees of His Church—to bring forth fruits of devotion, each one according to his kind and vocation. Devotion ought to be differently exercised by the gentleman, the artisan, the servant, the prince, the widow, the maiden, and the married woman. It is an error, or rather a heresy, to wish to banish the devout life from the regiment of soldiers, the mechanic’s shop, the court of princes, or the home of married people.',
            citation: 'Introduction to the Devout Life I, 3',
          },
        ],
      },
      {
        id: 'part-2-prayer-and-mass',
        title: 'Part II — Prayer, Meditation, and the Holy Sacrifice of the Mass',
        subtitle: 'Chapters I, II & XIV · How to Hear Mass and Unite the Soul to God',
        blocks: [
          {
            id: 'c032-p2-1',
            heading: 'Chapter I — The Necessity of Prayer',
            text: 'Prayer opens the understanding to the brightness of Divine Light, and the will to the warmth of Heavenly Love; nothing can so effectually purify the mind from its many ignorances, or the will from its perverse affections. It is as a healing water which causes the roots of our good desires to send forth fresh shoots, washes away the soul’s imperfections, and allays the thirst of passion.',
            citation: 'Introduction to the Devout Life II, 1',
          },
          {
            id: 'c032-p2-2',
            heading: 'Chapter XIV — Of Assisting at Holy Mass',
            text: 'I have not yet spoken of the sun of spiritual exercises, even the most holy, sacred, and sovereign Sacrifice and Sacrament of the Mass, the centre of the Christian religion, the heart of devotion, and the soul of piety; a mystery so ineffable as to comprise within itself the abyss of Divine Charity, whereby God, giving Himself really to us, communicates His graces and favours with royal magnificence. Endeavour therefore to assist every day at Holy Mass, that you may together with the priest offer the Sacrifice of your Redeemer to God His Father for yourself and for the whole Church.',
            citation: 'Introduction to the Devout Life II, 14',
          },
        ],
      },
      {
        id: 'part-3-virtues',
        title: 'Part III — The Practice of Virtue',
        subtitle: 'Chapters III & VIII · Patience, Gentleness, and Humility',
        blocks: [
          {
            id: 'c032-p3-1',
            heading: 'Chapter III — Of Patience',
            text: 'Patience is necessary for you, that, doing the will of God, you may receive the promise. Do not limit your patience to this or that kind of injury and affliction, but extend it universally to all such as it shall please God to send you, or permit to befall you. Often complain not of the evils which befall you; for he who complains sins, since self-love always magnifies our grievances.',
            citation: 'Introduction to the Devout Life III, 3 (Heb. 10:36)',
          },
          {
            id: 'c032-p3-2',
            heading: 'Chapter VIII — Of Gentleness Towards Ourselves and Others',
            text: 'One of the best exercises of gentleness we can perform is that whose subject is ourselves, in never fretting at our own imperfections; for although reason requires that we should be sorry and displeased when we commit any fault, we must nevertheless refrain from a bitter, gloomy, spiteful, and passionate displeasure. Have patience with all things, but chiefly have patience with yourself.',
            citation: 'Introduction to the Devout Life III, 8',
          },
        ],
      },
    ],
  },
  {
    schemaVersion: 1,
    editionId: 'true-devotion-to-the-blessed-virgin-en',
    workId: 'work-c052',
    catalogueId: 'C052',
    title: 'True Devotion to the Blessed Virgin',
    author: 'Louis-Marie Grignion de Montfort; Frederick William Faber, translator',
    version: '1.0.0',
    language: 'la-en',
    provenance: 'Public domain — Fr. Frederick William Faber translation (1863).',
    rightsSummary: 'Public domain worldwide (author d. 1716; Faber translation published 1863).',
    sections: [
      {
        id: 'part-1-necessity',
        title: 'Introduction & Part I — Devotion to Our Lady in God’s Plan',
        subtitle: '§§ 1–13 · By Mary Jesus Came into the World',
        blocks: [
          {
            id: 'c052-p1-1',
            heading: '§ 1 — The Incarnation Through Mary',
            latin: 'Ad Iesum per Mariam.',
            text: 'It was through the most Holy Virgin Mary that Jesus Christ came into the world, and it is also through her that He must reign in the world. Mary has been up to this time almost unknown; and that is one of the reasons why Jesus Christ is not known as He ought to be. If then, as is certain, the knowledge and the kingdom of Jesus Christ must come into the world, it can only be as a necessary consequence of the knowledge and reign of the most Holy Virgin Mary, who brought Him into the world for the first time, and will make His second advent full of splendour.',
            citation: 'True Devotion §§ 1, 13',
          },
          {
            id: 'c052-p1-2',
            heading: '§ 62 — Jesus Christ the Ultimate End',
            text: 'Jesus Christ our Saviour, true God and true Man, ought to be the last end of all our other devotions, else they would be false and delusive. Jesus Christ is the Alpha and the Omega, the beginning and the end of all things. If then we establish solid devotion to our Blessed Lady, it is only to establish more perfectly the devotion to Jesus Christ, and to put forward an easy and secure means for finding Jesus Christ.',
            citation: 'True Devotion §§ 61–62',
          },
        ],
      },
      {
        id: 'part-2-marks-of-true-devotion',
        title: 'Part II — Marks of True Devotion',
        subtitle: '§§ 105–110 · Interior, Tender, Holy, Constant, and Disinterested',
        blocks: [
          {
            id: 'c052-p2-1',
            heading: '§§ 105–109 — The Five Marks',
            text: 'True devotion to our Lady is interior: it comes from the mind and the heart; it flows from the esteem we have for her, from the high idea we have formed of her greatness, and from the love which we bear her. It is tender—full of confidence in the Blessed Virgin, like a child’s confidence in a loving mother. It is holy: it leads the soul to avoid sin and to imitate the virtues of the Blessed Virgin. It is constant: it confirms the soul in good, and does not easily abandon its spiritual exercises. Finally, it is disinterested: it inspires the soul not to seek itself, but God alone in His holy Mother.',
            citation: 'True Devotion §§ 105–110',
          },
        ],
      },
      {
        id: 'part-3-perfect-consecration',
        title: 'Part III — Perfect Consecration to Jesus Through Mary',
        subtitle: '§§ 120–126 & 257 · Total Donation & Living in Union with Mary',
        blocks: [
          {
            id: 'c052-p3-1',
            heading: '§ 120 — Essence of Perfect Consecration',
            text: 'All our perfection consists in being conformed, united, and consecrated to Jesus Christ; and therefore the most perfect of all devotions is, without any doubt, that which the most perfectly conforms, unites, and consecrates us to Jesus Christ. Now, Mary being the most conformed of all creatures to Jesus Christ, it follows that of all devotions that which most consecrates and conforms the soul to our Lord is devotion to His holy Mother, and that the more a soul is consecrated to Mary, the more is it consecrated to Jesus.',
            citation: 'True Devotion § 120',
          },
          {
            id: 'c052-p3-2',
            heading: '§ 257 — Doing All Actions Through, With, In, and For Mary',
            text: 'The principal interior practice of this devotion consists in doing all our actions through Mary, with Mary, in Mary, and for Mary, so that we may do them all the more perfectly through Jesus, with Jesus, in Jesus, and for Jesus. We must renounce our own intentions and operations, however good they may appear, to lose ourselves in the dispositions of the Blessed Virgin, especially when assisting at Holy Mass and receiving Holy Communion.',
            citation: 'True Devotion §§ 257–266',
          },
        ],
      },
    ],
  },
];

mkdirSync(PACKAGES_DIR, { recursive: true });

const editionsDoc = JSON.parse(readFileSync(EDITIONS_PATH, 'utf8'));
const bundlesDoc = JSON.parse(readFileSync(BUNDLES_PATH, 'utf8'));
const offersDoc = JSON.parse(readFileSync(OFFERS_PATH, 'utf8'));

const contentById = new Map(LAUNCH_CONTENTS.map((c) => [c.editionId, c]));
const serverEditions = [];

for (const ed of editionsDoc.editions) {
  const content = contentById.get(ed.editionId);
  if (!content) {
    throw new Error(`Missing launch package generator content for editionId=${ed.editionId}`);
  }
  const canonical = canonicalJson(content);
  const bytes = Buffer.from(canonical, 'utf8');
  const sha256 = sha256Hex(bytes);
  const byteLength = bytes.byteLength;
  const packageFile = `${ed.editionId}.json`;

  if (ed.catalogueId === 'C002' && ed.sha256 && ed.sha256 !== sha256) {
    throw new Error(`C002 Haydock hash drift detected (${sha256} !== ${ed.sha256})`);
  }

  writeFileSync(resolve(PACKAGES_DIR, packageFile), bytes);
  ed.sha256 = sha256;
  ed.byteLength = byteLength;

  serverEditions.push({
    editionId: ed.editionId,
    workId: ed.workId,
    catalogueId: ed.catalogueId,
    title: ed.title,
    author: ed.author,
    version: ed.version,
    access: ed.access,
    entitlementKey: ed.entitlementKey,
    productId: ed.productId,
    packageFile,
    sha256,
    byteLength,
    rightsReviewedAt: ed.rightsReviewedAt ?? editionsDoc.reviewedAt,
    provenance: ed.provenance,
    releasedAt: editionsDoc.reviewedAt,
  });
}

const serverCatalog = {
  schemaVersion: 1,
  reviewedAt: editionsDoc.reviewedAt,
  editions: serverEditions,
  bundles: bundlesDoc.bundles.map((b) => ({
    bundleId: b.bundleId,
    title: b.title,
    workIds: b.workIds,
    editionIds: b.editionIds,
    entitlementKey: b.entitlementKey,
    productId: b.productId ?? null,
  })),
  offers: offersDoc.offers,
};

writeFileSync(EDITIONS_PATH, `${JSON.stringify(editionsDoc, null, 2)}\n`, 'utf8');
writeFileSync(CATALOG_OUT, `${JSON.stringify(serverCatalog, null, 2)}\n`, 'utf8');

console.log(`✓ Built ${serverEditions.length} canonical launch edition packages in services/bookstore/data/packages/:`);
for (const ed of serverEditions) {
  console.log(`  - ${ed.catalogueId} ${ed.editionId} (${ed.access}): ${ed.byteLength} bytes, sha256=${ed.sha256.slice(0, 16)}…`);
}
console.log(`✓ Updated content/library/editions.json and services/bookstore/data/catalog.json`);
