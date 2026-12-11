/** Tokenizing, sentence splitting, word-form normalization and stable ids. Pure functions. */

export const STOPWORDS = new Set(
  `a about above across after afterwards again against all almost alone along already also although always am among amongst an and another any anyhow anyone anything anyway anywhere are aren't around as at back be became because become becomes becoming been before beforehand behind being below beside besides between beyond both but by can cannot can't could couldn't did didn't do does doesn't doing done don't down during each either else elsewhere enough even ever every everyone everything everywhere except few for former formerly from further had hadn't has hasn't have haven't having he hence her here hereafter hereby herein hers herself him himself his how however i if in indeed into is isn't it its it's itself just last latter latterly least less let's many may me meanwhile might mine more moreover most mostly much must my myself namely neither never nevertheless next no nobody none noone nor not nothing now nowhere of off often on once one only onto or other others otherwise our ours ourselves out over own per perhaps please put rather re same seem seemed seeming seems several she should shouldn't since so some somehow someone something sometime sometimes somewhere still such than that that's the their theirs them themselves then thence there thereafter thereby therefore therein thereupon these they this those though through throughout thru thus to together too toward towards under until up upon us very via was wasn't we well were weren't what whatever when whence whenever where whereafter whereas whereby wherein whereupon wherever whether which while whither who whoever whole whom whose why will with within without won't would wouldn't yet you your yours yourself yourselves s t d ll m o re ve y shall unto also etc eg ie e.g i.e vs viz cf ca`.split(/\s+/),
);

/**
 * Words that are common in any textbook and never a concept on their own.
 * They may still appear inside a longer phrase ("rate of reaction").
 */
export const GENERIC = new Set(
  `able according account activity activities extra additional addition additional affect age aim allow allows amount answer apply approach area areas argue around article aspect aspects assume attempt available based basic basis begin best better big bit book called care case cases cause caused certain chapter chapters change changes characteristic choose clear close common commonly compare complete concept concepts conclusion condition conditions consider considered contain contains context continue contrast course cover create current data deal define defined definition degree depend depends describe described description detail details determine develop developed development difference differences different difficult direct discuss discussed discussion due early easy effect effects end enough entire equal especially essential establish even event events evidence exactly example examples exercise exist expect explain explained explanation express extent fact factor factors far feature features figure figures final find finding findings first follow following follows form forms found full fully function functions general generally get give given gives go good great group groups half hand happen help high higher highly however idea ideas identify image important include included includes including increase indicate individual information instance instead interest introduce introduced introduction issue issues item items keep key kind kinds know known large larger last later lead learn least left less level levels like likely limit line lines list little long look low lower main mainly major make makes making manner many mark mean meaning means measure method methods might mind mm model models moreover move name named need needs new non note noted notes number numbers object observe obtain obtained occur occurs often old open order original others outline overall page pages paper part particular particularly parts people period place play point points possible present presented previous previously principle principles problem problems process produce provide provided purpose question questions range rather reach read real reason reasons refer related relation relationship relatively remain report represent represented require required requires research respect result results return review right role same say section sections see seen sense series set show shown shows side significant significantly similar similarly simple simply single situation size small smaller sort source specific stage stages start state stated statement step steps study studies subject such suggest summary support sure system take taken term terms test text thing things think thus time times title today topic total true try turn type types understand understanding unit units use used useful uses using usually value values various view way ways whole wide work works world write written year years yes`.split(/\s+/),
);

/** Common verbs (base forms). Used to keep verb phrases like "releases energy" out of the concept list. */
const VERBS = `absorb accept achieve act add adjust affect allow alter appear apply arise assume attach attract avoid become begin believe belong bind break bring build calculate carry cause change check choose claim combine come compare compete concern conclude conduct connect consider consist constitute contain continue contribute control convert correspond create cross cut decide decline decrease define demonstrate depend derive describe design destroy detect determine develop differ divide do draw drive eat emerge emit employ enable encourage end ensure enter establish examine exist expand expect experience explain express extend fall feed feel fill find flow follow form found function gain generate get give go grow happen have hold identify illustrate imply improve include increase indicate induce influence inhibit involve join keep kill know lack last lead learn leave lie limit link live look lose maintain make manage mean measure meet move need note observe obtain occur offer open operate pass perform permit place play point possess predict prefer prepare present prevent produce promote protect prove provide pull push put raise reach react read receive recognize reduce refer reflect regard regulate relate release rely remain remove repeat replace represent reproduce require respond rest result return reveal rise run say see seem select send separate serve set share show shrink sit solve speak spread stand start stay stimulate stop store stress study suggest supply support surround survive take tend think transfer transform travel treat trigger try turn undergo understand use vary want work write yield`.split(' ');
const VERB_FORMS = new Set<string>();
for (const v of VERBS) {
  const stem = v.endsWith('e') ? v.slice(0, -1) : v;
  VERB_FORMS.add(v);
  VERB_FORMS.add(/(s|x|z|ch|sh)$/.test(v) ? v + 'es' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ies' : v + 's');
  VERB_FORMS.add(/[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ied' : stem + 'ed');
}
for (const irr of 'began begun became broke broken brought built came did done drew drawn drove driven ate eaten fell felt found gave given got gotten went gone grew grown had has held kept knew known led left lay lain lost made meant met paid put ran rose risen said saw seen sent set showed shown sat spoke spoken spread stood took taken thought told tried turned understood wrote written'.split(' '))
  VERB_FORMS.add(irr);
/** Words that are verbs but very often nouns too; allowed inside concepts ("active transport", "chemical change"). */
const NOUN_TOO = new Set(
  'act change control cross cut design drive end experience fall feed flow form function increase decrease lack limit link need note place play point release rest result return rise run set share stress study supply support transfer transform travel turn use work yield store study respond test display process transport charge cause decline exchange reaction balance access feature model state pattern measure structure output input'.split(
    ' ',
  ),
);
export function isVerbForm(lower: string): boolean {
  return VERB_FORMS.has(lower) && !NOUN_TOO.has(lower);
}
/** True for "-s"/"-ed" forms of verbs, which never end a noun phrase ("respiration produces"). */
export function isFiniteVerb(lower: string): boolean {
  if (!VERB_FORMS.has(lower)) return false;
  if (VERBS.includes(lower)) return false;
  // Plurals of noun-verbs ("changes", "functions") are usually nouns.
  if (/s$/.test(lower) && (NOUN_TOO.has(lower.replace(/e?s$/, '')) || NOUN_TOO.has(lower.slice(0, -1)))) return false;
  return true;
}

/** A verb's base form that is not also a common noun ("contain", not "plant"). */
export function isBareVerb(lower: string): boolean {
  return VERBS.includes(lower) && !NOUN_TOO.has(lower);
}

/** "higher", "larger", "smaller": comparative forms of adjectives. */
export function isComparative(lower: string): boolean {
  const m = /^(.+?)(?:r|er)$/.exec(lower);
  if (!m) return false;
  const stem = lower.replace(/er$/, '');
  return ['more', 'less', 'greater', 'fewer', 'lesser'].includes(lower) || ADJECTIVES.has(stem) || ADJECTIVES.has(stem + 'e') || ADJECTIVES.has(lower.replace(/ier$/, 'y')) || ADJECTIVES.has(stem.replace(/(.)\1$/, '$1'));
}

/** Number words are never concepts on their own. */
for (const w of 'one two three four five six seven eight nine ten eleven twelve twenty hundred thousand million billion first second third fourth fifth half unlike despite whereas although via let lets etc'.split(' ')) STOPWORDS.add(w);

export const ADJECTIVES = new Set(
  `able active average genetic biological molecular cellular chemical environmental mental human bad basic big black blue bright broad brown central certain cheap chemical clean clear cold common complete complex constant correct dark dead deep difficult direct dry early easy electric electrical empty equal essential even exact external false fast few final fine flat free fresh full general good great green grey gray hard heavy high hot huge important individual inner internal key large late least left light likely little living local long loose low main major many minor modern more most narrow natural negative net new normal old open organic other outer overall particular passive physical poor positive possible potential powerful present primary private proper public pure quick rapid rare raw real recent red relative rich right rough round safe same secondary separate serious sharp short significant similar simple single slow small smooth social soft solid special specific stable standard steady strong sudden suitable sure thick thin tight total traditional true typical unique upper useful usual various vital warm weak white whole wide wild wrong yellow young`.split(/\s+/),
);

const IRREGULAR: Record<string, string> = {
  children: 'child', people: 'person', men: 'man', women: 'woman', mice: 'mouse', geese: 'goose', feet: 'foot',
  teeth: 'tooth', data: 'data', media: 'medium', analyses: 'analysis', criteria: 'criterion', phenomena: 'phenomenon',
  nuclei: 'nucleus', fungi: 'fungus', stimuli: 'stimulus', cacti: 'cactus', radii: 'radius', foci: 'focus',
  matrices: 'matrix', indices: 'index', vertices: 'vertex', appendices: 'appendix', theses: 'thesis',
  hypotheses: 'hypothesis', axes: 'axis', crises: 'crisis', diagnoses: 'diagnosis', bases: 'base', leaves: 'leaf',
  lives: 'life', wives: 'wife', knives: 'knife', halves: 'half', selves: 'self', shelves: 'shelf', wolves: 'wolf',
  calves: 'calf', loaves: 'loaf', thieves: 'thief', species: 'species', series: 'series', news: 'news',
  mathematics: 'mathematics', physics: 'physics', economics: 'economics', genetics: 'genetics', ethics: 'ethics',
  politics: 'politics', statistics: 'statistics', analysis: 'analysis', basis: 'basis', status: 'status',
  bacteria: 'bacterium', algae: 'alga', larvae: 'larva', vertebrae: 'vertebra', formulae: 'formula',
  alumni: 'alumnus', curricula: 'curriculum', strata: 'stratum', spectra: 'spectrum', quanta: 'quantum',
  maxima: 'maximum', minima: 'minimum',
};

/** Reduces a word to a simple base form so "enzymes" and "enzyme" match. */
export function lemma(word: string): string {
  const w = word.toLowerCase().replace(/[’']s$/, '').replace(/[’']/g, "'");
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (w.length <= 3 || /\d/.test(w)) return w;
  if (/(ss|us|is|ous|ics|sis)$/.test(w)) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(sses|xes|ches|shes|zzes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'’]*/gu;

export function words(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

export interface Token {
  word: string;
  lower: string;
  lemma: string;
  start: number;
  end: number;
  stop: boolean;
}

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(WORD_RE)) {
    const word = m[0].replace(/[’']+$/, '');
    const lower = word.toLowerCase();
    out.push({ word, lower, lemma: lemma(lower), start: m.index!, end: m.index! + word.length, stop: STOPWORDS.has(lower) });
  }
  return out;
}

export function phraseKey(text: string): string {
  return words(text)
    .map((w) => lemma(w))
    .join(' ');
}

const ABBREV = new Set(
  'e.g i.e etc vs fig figs al dr mr mrs ms prof no nos vol vols pp p approx ca cf eq eqs ch sec st jr sr inc ltd co ed eds est dept univ min max mt ft lb oz jan feb mar apr jun jul aug sep sept oct nov dec viz resp ref refs'.split(
    ' ',
  ),
);

/** Splits a paragraph into sentences without breaking on "e.g.", "Fig. 3", initials or decimals. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /([.!?]["”’)\]]*)\s+(?=["“(\[]?[\p{Lu}\d])/gu;
  for (const m of text.matchAll(re)) {
    const end = m.index! + m[1].length;
    const before = text.slice(start, m.index!);
    const lastWord = (before.match(/([\p{L}.]+)$/u)?.[1] ?? '').toLowerCase().replace(/\.$/, '');
    if (m[1].startsWith('.')) {
      if (ABBREV.has(lastWord)) continue;
      if (/^\p{Lu}$/u.test(before.slice(-1)) && /(^|\s)\p{Lu}$/u.test(before)) continue; // initials like "J. Smith"
      if (/^[a-z]$/i.test(lastWord) && /\.[a-z]$/i.test(before)) continue; // "U.S."
    }
    const s = text.slice(start, end).trim();
    if (s) out.push(s);
    start = end;
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

/** Small, fast, stable string hash (cyrb53) rendered in base 36. */
export function hashId(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Picks a nice display label for a phrase from the surface forms seen. */
export function displayLabel(forms: Map<string, number>): string {
  const entries = [...forms.entries()].sort((a, b) => b[1] - a[1]);
  // Prefer a lowercase form unless the term is an acronym or always capitalized.
  const lower = entries.find(([f]) => f === f.toLowerCase());
  const best = entries[0][0];
  if (/^[\p{Lu}\d]{2,}s?$/u.test(best)) return best;
  if (lower && lower[1] >= entries[0][1] * 0.25) return lower[0];
  return best;
}

export function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:.\s]+$/, '') + '…';
}
