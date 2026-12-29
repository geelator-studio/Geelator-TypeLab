/**
 * Fontself Maker + Stephen Nixon (`thundernixon` Gist dda6de7732dfd6dac4a1f801022a7127)
 * Typography Spacing & Sentence Kerning Proof Suite.
 *
 * Includes:
 * - Fontself-style Kerning Pad strings (`nnva`, `HHVA`, `HVan`, `008088088`) + Paul Barnes spacing standard
 * - Sanitized "Kern King" sentence proofs (lowercase, ALL-CAPS, Title/Mixed Case)
 * - Emil Ruder two-paragraph optical color balance test (straight/round vs diagonal v,w,x,y,k,z,r,t)
 * - Numbers, Currency, Pro Symbols & Pi matrix
 * - Indonesian & Display Brand headline proofs
 * - Smart missing-glyph fallback (prevents `.notdef` boxes for uncreated smart quotes / accents)
 */
import type { GlyphData } from '../types/studio';

export type ProofCategoryId = 'ab' | 'AB' | 'Ab' | 'num' | 'ruder' | 'id';

export interface ProofCategory {
  id: ProofCategoryId;
  shortLabel: string;
  title: string;
  subtitle: string;
  /** Clickable Fontself-style Kerning Pad tokens (each highlights a target pair [L, R]) */
  padTokens: Array<{ display: string; left: string; right: string }>;
  /** Optional Paul Barnes sidebearing rhythm string */
  paulBarnes?: string;
  /** Multi-sentence paragraph(s) for live line-spacing & kerning proofing */
  paragraphs: string[];
}

function makePadList(prefix: string, pairs: string[], suffix = ''): Array<{ display: string; left: string; right: string }> {
  return pairs
    .filter(p => p.length === 2)
    .map(p => ({
      display: `${prefix}${p}${suffix}`,
      left: p[0],
      right: p[1]
    }));
}

export const KERN_KING_LOWER =
  "lynx tuft frogs, dolphins abduct by proxy the ever awkward klutz, dud, dummkopf, jinx snubnose filmgoer, orphan sgt. renfruw grudgek reyfus, md. sikh psych if halt tympany jewelry sri heh! twyer vs jojo pneu fylfot alcaaba son of nonplussed halfbreed bubbly playboy guggenheim daddy coccyx sgraffito effect, vacuum dirndle impossible attempt to disvalue, muzzle the afghan czech czar and exninja, bob bixby dvorak wood dhurrie savvy, dizzy eye aeon uvula scrungy picnic luxurious special type carbohydrate ovoid adzuki kumquat bomb? afterglows gold girl pygmy gnome lb. ankhs acme aggroupment akmed brouhha tv wt. ujjain ms. oz abacus mnemonics bhikku khaki bwana aorta embolism vivid owls often kvetch otherwise, wysiwyg densfort wright you’ve absorbed rhythm, put obstacle kyaks krieg kern wurst subject enmity equity coquet quorum pique tzetse sulfhydryl briefcase ajax ehler kafka fjord elfship halfdressed jugful eggcup hummingbirds swingdevil bagpipe legwork reproachful hunchback archknave baghdad wejh rijswijk rajbansi rajput ajdir okay weekday obfuscate subpoena liebknecht arcticward boldface maidkin adjective adcraft adman dwarfness applejack darkbrown kiln palzy always farmland flimflam unbossy nonlineal stepbrother lapdog stopgap sx countdown basketball beaujolais flowchart aztec lazy bozo syrup tarzan annoying yucky squire when hiho mayhem nietzsche gumdrop milk ambidextrously lacquer byway hobgoblins crabmill aqua hawaii blvd. subquality byzantine empire debt obvious cervantes anecdote flicflac mechanicville bedbug couldn’t i’ve it’s they’ll they’d headquarter burkhardt xerxes atkins ebenezer amtrak amway fixity axmen upjohn";

export const KERN_KING_UPPER = KERN_KING_LOWER.toUpperCase();

export const KERN_KING_MIXED =
  "Aaron Abraham Adam Aeneas Agfa Ahoy Aileen Akbar Americanism Anglican Aorta April Fool’s Day Aqua Lung (Tm.) Arabic Ash Wednesday Authorized Version Ave Maria Away Axel Ay Aztec Bhutan Bill Bjorn Bvart Bzonga California Cervantes Chicago Clute City, Tx. Cmdr. Cnossus Coco Cracker Georgia Cwacker Cyrano David Debra Dharma Diane Djakarta Dnepr Doris Dudley Dwayne Dylan Dzerzhinsk Eames Ectomorph Eden Eerie Effingham Egypt Eiffel Tower Eject Ekland Elmore Entreaty Eolian Equine Erasmus Eskimo Ethiopia Europe Eva Ewan Exodus Jan van Eyck Ezra Fabian February Fifi Fjord Florida France Fury Fyn Gabriel Gdynia Gehrig Ghana Gilligan Gjellerup Glen Gnosis Gregory Guinevere Gwathmey Gypsy Hebrew Hileah Horace Hrdlicka Hubert Hwang Hyacinth Ibsen Iceland Idaho Iggy Iliad Immediate Innocent Ione Ireland Island Ivert Iwerks Ixnay Iy Jasper Jenks Jill Jorge Julie Kerry Kharma Kiki Klear Koko Kruse Kylie Leslie Llama Lorrie Lucy Lyle Madeira Mechanic Minnie Morrie Music My Nanny Nellie Novocane Null Nyack Oak Oblique Odd Oedipus Off Ohio Oil Oklahoma Olio Omni Only Oops Opera Order Ostra Ottmar Out Ovum Ow Ox Oyster Oz Parade Pepe Pfister Phil Pippi Please Pneumonia Porridge Price Psalm Purple Pv Pw Pyre Quincy Radio Red Rhea Right Roche Rural Rwanda Ryder Sacrifice Series Sgraffito Shirt Sister Skeet Slow Smore Snoop Soon Special Squire Suzy Svelte Swiss Szach Teach There Title Total Trust Tulip Twice Tyler Tzean Udder Unkempt Ursula Use Utmost Uvula Valerie Velour Vicky Volvo Water Were Where With World Wyler Xavier Xerox Xylophone Year Yipes Yo Ys Yu Zabar’s Zero Zizi Zorro Zu Zy Don’t I’ll I’m";

export const PAUL_BARNES_LOWER =
  'nnonnoonoo nnannooaoo nnbnnooboo nncnnoocoo nndnnoodoo nnennooeoo nnfnnoofoo nngnnoogoo nnhnnoohoo nninnooioo nnjnnoojoo nnknnookoo nnlnnooloo nnmnnoomoo nnpnnoopoo nnqnnooqoo nnrnnooroo nnsnnoosoo nntnnootoo nnunnoouoo nnvnnoovoo nnwnnoowoo nnxnnooxoo nnynnooyoo nnznnoozoo';

export const PAUL_BARNES_UPPER =
  'HHOHHOOHOO HHAHHOOAOO HHBHHOOBOO HHCHHOOCOO HHDHHOODOO HHEHHOOEOO HHFHHOOFOO HHGHHOOGOO HHIHHOOIOO HHJHHOOJOO HHKHHOOKOO HHLHHOOLOO HHMHHOOMOO HHNHHOONOO HHPHHOOPOO HHQHHOOQOO HHRHHOOROO HHSHHOOSOO HHTHHOOTOO HHUHHOOUOO HHVHHOOVOO HHWHHOOWOO HHXHHOOXOO HHYHHOOYOO HHZHHOOZOO';

export const PAUL_BARNES_NUM =
  '008088088 0010088188 0020088288 0030088388 0040088488 0050088588 0060088688 0070088788 0090088988';

export const EMIL_RUDER_STRAIGHT =
  'bibel malhabile modo biegen peuple punibile blind qualifier quindi damals quelle dinamica china quelque analiso schaden salomon macchina schein sellier secondo lager sommier singolo legion unique possibile mime unanime unico mohn usuel legge nagel abonner unione puder agir punizione quälen aiglon dunque huldigen allégir quando geduld alliance uomini';

export const EMIL_RUDER_DIAGONAL =
  'vertrag crainte screw verwalter croyant science verzicht fratricide sketchy vorrede frivolité story yankee instruction take zwetschge lyre treaty zypresse navette tricycle fraktur nocturne typograph kraft pervertir vanity raffeln presto victory reaktion prévoyant vivacity rekord priorité wayward revolte proscrire efficiency tritt raviver without trotzkopf tactilité through tyrann arrêt known';

export const PROOF_CATEGORIES: ProofCategory[] = [
  {
    id: 'ab',
    shortLabel: 'ab',
    title: 'Lowercase (Fontself Pad + Kern King)',
    subtitle: 'Klik blok di Kerning Pad atau klik kata mana pun di kalimat bawah untuk langsung mengedit kerning pasangannya.',
    padTokens: makePadList('nn', [
      'ko', 'rq', 'rg', 'ro', 'rd', 'ke', 're', 'rc', 'ox', 'ff',
      'ry', 'va', 'rv', 'xo', 'yo', 'vo', 've', 'wa', 'wo', 'we',
      'xa', 'xe', 'ya', 'ye', 'av', 'aw', 'ay', 'ov', 'ow', 'oy'
    ]),
    paulBarnes: PAUL_BARNES_LOWER,
    paragraphs: [KERN_KING_LOWER]
  },
  {
    id: 'AB',
    shortLabel: 'AB',
    title: 'UPPERCASE (Fontself Pad + Kern King Caps)',
    subtitle: 'Uji keseimbangan huruf besar miring & berongga (AV, VA, AW, WA, AY, YA, TO, TA, LT, FA, PA).',
    padTokens: makePadList('HH', [
      'VA', 'AV', 'WA', 'AW', 'YA', 'AY', 'TO', 'TA', 'LT', 'LV',
      'LW', 'LY', 'FA', 'PA', 'AT', 'KO', 'KY', 'VO', 'WO', 'YO'
    ]),
    paulBarnes: PAUL_BARNES_UPPER,
    paragraphs: [KERN_KING_UPPER]
  },
  {
    id: 'Ab',
    shortLabel: 'Ab',
    title: 'Title / Mixed Case (Huruf Besar → Kecil)',
    subtitle: 'Pasangan paling krusial untuk judul & nama (To, Ta, Te, Va, Vo, Wa, Wo, Ya, Yo, Tw, Ty, Ko, Fa).',
    padTokens: makePadList('H', [
      'Va', 'Vo', 'Ve', 'Wa', 'Wo', 'We', 'Ya', 'Yo', 'Ye', 'To',
      'Ta', 'Te', 'Tr', 'Tw', 'Ty', 'Tv', 'Ko', 'Ke', 'Fa', 'Pa'
    ], 'n'),
    paragraphs: [KERN_KING_MIXED]
  },
  {
    id: 'num',
    shortLabel: '1) $%',
    title: 'Angka, Mata Uang & Simbol Komersial',
    subtitle: 'Uji ritme angka tabular/proporsional, harga mata uang ($ € £ ¢), persen/permil, derajat, & tanda baca.',
    padTokens: makePadList('00', [
      '10', '11', '14', '17', '20', '34', '47', '74', '70', '89',
      '$1', '€2', '£3', '9¢', '5%', '0°', '(1', '1)'
    ], '0'),
    paulBarnes: PAUL_BARNES_NUM,
    paragraphs: [
      '0010203040500607080900  10112131415116171819100  40414243445446474849400  7071727374757677879700',
      '(1) (2) (3) (4) (5) (6) (7) (8) (9) (0)   2020–2026   09:30–17:45   #01 @studio',
      '$00 $10 $25 $49 $74 $99   €10 €25 €49 €80   £10 £25 £75   25¢ 50¢ 99¢',
      '10% 25% 50% 75%   5‰ 12‰   0-0.0,0…0°   74°C 98°F   ±15   12×8÷4≠7   ≤100 ≥50',
      '3.1415926535897932384626433832795028841971693993751058209749445923078164062862089986280348253421170679'
    ]
  },
  {
    id: 'ruder',
    shortLabel: 'Ruder',
    title: 'Tes Keseimbangan "Warna" Emil Ruder (Lurus vs Miring v,w,x,y)',
    subtitle: 'Paragraf 1 berisi huruf lurus/bulat; Paragraf 2 penuh huruf diagonal (v, w, x, y, r, t, k, z). Keduanya harus tampak sama rata kepadatannya!',
    padTokens: makePadList('nn', ['va', 'vo', 've', 'wa', 'wo', 'we', 'xa', 'xo', 'ya', 'yo', 'rv', 'rw', 'ry', 'tw', 'ty']),
    paragraphs: [EMIL_RUDER_STRAIGHT, EMIL_RUDER_DIAGONAL]
  },
  {
    id: 'id',
    shortLabel: 'ID / Brand',
    title: 'Kalimat Bahasa Indonesia & Poster Display',
    subtitle: 'Kata-kata Indonesia & headline brand yang kaya vokal bertemu huruf miring (v, w, x, y, k, t).',
    padTokens: makePadList('', [
      'va', 'wa', 'ya', 'ka', 'ta', 'av', 'aw', 'ay',
      'VA', 'WA', 'YA', 'KA', 'TA', 'AV', 'AW', 'AY'
    ]),
    paragraphs: [
      'waktu wujud warna karya raya syarat khawatir mewah nyawa vokal eksklusif proyek visual eksplorasi frekuensi kualitas fleksibel swadaya konveksi teks tekstur struktur',
      'WAKTU WUJUD WARNA KARYA RAYA SYARAT KHAWATIR MEWAH VOKAL EKSKLUSIF PROYEK VISUAL VOYAGER WAVEFORM OXYGEN GRANITE RIOT CYBERNETIC TOKYO VELOCITY APEX VORTEX'
    ]
  }
];

const FALLBACK_CHAR_MAP: Record<string, string> = {
  '’': "'",
  '‘': "'",
  '”': '"',
  '“': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  'ä': 'a',
  'é': 'e',
  'è': 'e',
  'ê': 'e',
  'ö': 'o',
  'ü': 'u',
  'ß': 'ss'
};

/**
 * Replaces characters not yet drawn in `glyphs` with clean ASCII equivalents
 * so proofing paragraphs never clutter with `.notdef` boxes before symbols/accents are built!
 */
export function adaptProofTextToGlyphs(
  text: string,
  glyphs: Record<string, GlyphData>,
  enableFallback = true
): { adapted: string; replacedCount: number } {
  if (!enableFallback) return { adapted: text, replacedCount: 0 };

  const hasLower = 'abcdefghijklmnopqrstuvwxyz'.split('').some(c => Boolean(glyphs[c]?.contours?.length));
  const hasUpper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').some(c => Boolean(glyphs[c]?.contours?.length));

  let src = text;
  if (!hasLower && hasUpper) {
    src = src.toUpperCase();
  } else if (!hasUpper && hasLower) {
    src = src.toLowerCase();
  }

  let replacedCount = 0;
  let out = '';
  for (const ch of src) {
    if (ch === ' ' || ch === '\n' || ch === '\t' || glyphs[ch]?.contours?.length) {
      out += ch;
      continue;
    }
    if (FALLBACK_CHAR_MAP[ch] !== undefined) {
      const fb = FALLBACK_CHAR_MAP[ch];
      out += fb;
      replacedCount++;
      continue;
    }
    // Omit unsupported exotic symbol (e.g. £/‰ before Auto-Rakit) only if completely absent so words don't show .notdef boxes
    replacedCount++;
  }

  return { adapted: out.replace(/ {3,}/g, '  '), replacedCount };
}
