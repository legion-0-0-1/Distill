/**
 * Finds definitions and acronyms using the ways textbooks phrase them.
 * Every hit keeps the original sentence so it can be cited.
 */
import { GENERIC, STOPWORDS, words } from './text';

export interface DefinitionHit {
  term: string;
  text: string; // the defining text shown to the person
  pattern: string;
  confidence: number;
  alias?: string;
}

const BAD_START = new Set(
  'this that these those it its they them their there here he she we you i our his her which what who whom whose such each every one all both some many most another other any no none either neither much more less several few if when while although because since so thus hence therefore however then also only even just still yet first second third finally next another example'.split(
    ' ',
  ),
);

const TERM = String.raw`([\p{L}][\p{L}\p{N}'’\-/ ]{0,58}?[\p{L}\p{N}])`;
const ACR = String.raw`(?:\s*\(([^)]{1,40})\))?`;
const LEAD = String.raw`^(?:(?:in|for)\s+[\p{L} ]{2,30},\s+)?(?:(?:the|an?)\s+)?`;

function cleanTerm(raw: string): string | null {
  let t = raw.trim().replace(/^["“'‘]|["”'’]$/g, '').replace(/\s+/g, ' ');
  t = t.replace(/^(the|an?)\s+/i, '');
  const ws = words(t);
  if (!ws.length || ws.length > 6) return null;
  if (t.length < 2 || t.length > 60) return null;
  const first = ws[0].toLowerCase();
  const last = ws[ws.length - 1].toLowerCase();
  if (BAD_START.has(first) || STOPWORDS.has(last)) return null;
  if (ws.every((w) => STOPWORDS.has(w.toLowerCase()) || GENERIC.has(w.toLowerCase()))) return null;
  if (/^\d/.test(t)) return null;
  if (/\b(is|are|was|were|be|been|has|have|had|can|will|would|should|may|might|must|do|does|did)\b/i.test(t)) return null;
  return t;
}

const STRONG: { re: RegExp; pattern: string; confidence: number; termGroup: number; aliasGroup?: number }[] = [
  {
    re: new RegExp(String.raw`${LEAD}${TERM}${ACR},?\s+(?:is|are|can be|may be|will be)\s+(?:formally\s+|generally\s+|commonly\s+|usually\s+|simply\s+)?(?:defined|described)\s+as\s+(.{6,})`, 'iu'),
    pattern: 'defined as',
    confidence: 0.95,
    termGroup: 1,
    aliasGroup: 2,
  },
  {
    re: new RegExp(String.raw`${LEAD}${TERM}${ACR},?\s+(?:refers|refer|is used to refer|is a term used to refer|is the term used for|is a term for)\s+to?\s*(.{6,})`, 'iu'),
    pattern: 'refers to',
    confidence: 0.92,
    termGroup: 1,
    aliasGroup: 2,
  },
  {
    re: new RegExp(String.raw`${LEAD}${TERM}${ACR},?\s+(?:means|denotes|signifies)\s+(.{6,})`, 'iu'),
    pattern: 'means',
    confidence: 0.85,
    termGroup: 1,
    aliasGroup: 2,
  },
  {
    re: new RegExp(String.raw`^(?:we|one)\s+(?:can\s+)?(?:define|call|term)s?\s+(?:(?:the|an?)\s+)?${TERM}\s+as\s+(.{6,})`, 'iu'),
    pattern: 'we define',
    confidence: 0.9,
    termGroup: 1,
  },
  {
    re: new RegExp(String.raw`^by\s+(?:(?:the|an?)\s+)?${TERM},?\s+(?:we|one)\s+means?\s+(.{6,})`, 'iu'),
    pattern: 'by X we mean',
    confidence: 0.9,
    termGroup: 1,
  },
];

/** "… is called X." The term sits at the end of the sentence. */
const TRAILING = new RegExp(
  String.raw`^(.{12,}?)\s+(?:is|are|was|were)\s+(?:also\s+|often\s+|commonly\s+|usually\s+|sometimes\s+)?(?:called|known\s+as|termed|named|referred\s+to\s+as)\s+(?:an?\s+|the\s+)?["“‘']?([\p{L}][\p{L}\p{N}'’\- ]{1,50}?)["”’']?(?:\s*\(([^)]{1,30})\))?\s*[.;]?$`,
  'iu',
);

/** "X is a …" — the classic genus-and-difference form. Weaker; checked against term salience later. */
const COPULA = new RegExp(
  String.raw`${LEAD}${TERM}${ACR},?\s+(?:is|are)\s+(an?|the|one of the|any|those|that|a type of|a kind of|a form of)\s+(.{8,})`,
  'iu',
);

/** "Decomposers are organisms that …": the plural form has no article. */
const PLURAL_COPULA = new RegExp(
  String.raw`${LEAD}${TERM}${ACR},?\s+are\s+((?:[\p{L}-]+\s+){0,2}[\p{L}-]+s)\s+(?:that|which|where|in which|whose|with|used|found|made|formed)\s+(.{8,})`,
  'iu',
);

const WEAK_PREDICATE = /^(result|reason|first|best|same|following|case|problem|way|key|main|only|most|answer|goal|aim|purpose|idea|point|question|fact|example|thing|part of this|subject of)\b/i;

const GLOSSARY = /^([\p{L}][\p{L}\p{N}'’\-/ ]{1,48}?)\s*(?:\(([^)]{1,30})\))?\s*(?::|\s[–—]\s|\s-\s)\s*(.{12,})$/u;
const GLOSSARY_SKIP = new Set(
  'note notes example examples answer answers solution solutions step hint remember summary source figure table exercise question questions tip warning caution important key point aim objective objectives activity case study proof theorem lemma corollary'.split(
    ' ',
  ),
);
const DEFINITION_PREFIX = /^definition\s*[\d.]*\s*(?:\(([^)]{1,40})\))?\s*[:.]\s*/i;

export function findDefinitions(sentence: string, boldLead?: string, isBlockStart = false): DefinitionHit[] {
  const hits: DefinitionHit[] = [];
  let s = sentence.trim();
  let namedByPrefix: string | null = null;

  const pre = s.match(DEFINITION_PREFIX);
  if (pre) {
    namedByPrefix = pre[1] ? cleanTerm(pre[1]) : null;
    s = s.slice(pre[0].length);
  }

  // Bold lead-in at the start of a paragraph: "Osmosis: the movement of …" or "Osmosis. The movement …"
  if (isBlockStart && boldLead) {
    const lead = boldLead.replace(/[:.\-–—]\s*$/, '').trim();
    const term = cleanTerm(lead);
    if (term && sentence.length > lead.length + 12) {
      const rest = sentence.slice(sentence.indexOf(boldLead) + boldLead.length).replace(/^\s*[:.\-–—]\s*/, '').trim();
      if (rest.split(/\s+/).length >= 4) {
        const restIsDefinition = !/^(is|are)\b/i.test(rest) ? rest : `${term} ${rest}`;
        hits.push({ term, text: restIsDefinition, pattern: 'bold term', confidence: 0.85 });
        return hits;
      }
    }
  }

  for (const p of STRONG) {
    const m = s.match(p.re);
    if (!m) continue;
    const term = cleanTerm(m[p.termGroup]);
    if (!term) continue;
    const alias = p.aliasGroup && m[p.aliasGroup] ? cleanAlias(m[p.aliasGroup]) : undefined;
    hits.push({ term, text: sentence, pattern: p.pattern, confidence: p.confidence, alias });
    return hits;
  }

  const t = s.match(TRAILING);
  if (t) {
    const term = cleanTerm(t[2]);
    if (term && t[1].split(/\s+/).length >= 3 && !/^(it|this|that|they|these)\b/i.test(t[1])) {
      hits.push({ term, text: sentence, pattern: 'is called', confidence: 0.88, alias: t[3] ? cleanAlias(t[3]) : undefined });
      return hits;
    }
  }

  const g = s.match(GLOSSARY);
  if (g && (isBlockStart || boldLead)) {
    const term = cleanTerm(g[1]);
    if (term && !GLOSSARY_SKIP.has(term.toLowerCase()) && words(term).length <= 5) {
      hits.push({ term, text: g[3].trim(), pattern: 'glossary', confidence: boldLead ? 0.85 : 0.6, alias: g[2] ? cleanAlias(g[2]) : undefined });
      return hits;
    }
  }

  const c = s.match(COPULA);
  if (c) {
    const term = cleanTerm(c[1]);
    const predicate = c[4];
    if (term && !WEAK_PREDICATE.test(predicate) && predicate.split(/\s+/).length >= 4) {
      hits.push({
        term: namedByPrefix ?? term,
        text: sentence,
        pattern: 'is a',
        // A name given with its abbreviation is being introduced, even if only the abbreviation is used afterwards.
        confidence: namedByPrefix ? 0.9 : /^\p{Lu}[\p{Lu}\d]+s?$/u.test(c[2]?.trim() ?? '') ? 0.8 : 0.55,
        alias: c[2] ? cleanAlias(c[2]) : undefined,
      });
      return hits;
    }
  }

  const pc = s.match(PLURAL_COPULA);
  if (pc) {
    const term = cleanTerm(pc[1]);
    if (term && /s$/i.test(term) && !WEAK_PREDICATE.test(pc[3])) {
      hits.push({ term, text: sentence, pattern: 'is a', confidence: 0.55, alias: pc[2] ? cleanAlias(pc[2]) : undefined });
      return hits;
    }
  }

  if (namedByPrefix) hits.push({ term: namedByPrefix, text: s, pattern: 'definition label', confidence: 0.9 });
  return hits;
}

function cleanAlias(raw: string): string | undefined {
  const a = raw.trim().replace(/^(or|also|i\.e\.|e\.g\.)\s+/i, '');
  if (!a || a.length > 30 || /\d{3,}/.test(a) || /^(see|e\.g|for example|fig)/i.test(a)) return undefined;
  return a;
}

export interface AcronymHit {
  short: string;
  long: string;
}

const ACRO_A = /((?:[\p{L}][\p{L}\-]*\s+){1,8}?[\p{L}][\p{L}\-]*)\s+\(([\p{Lu}][\p{Lu}\d&]{1,8}s?)\)/gu;
const ACRO_B = /\b([\p{Lu}][\p{Lu}\d&]{1,8}s?)\s+\(((?:[\p{L}][\p{L}\-]*\s+){1,8}[\p{L}][\p{L}\-]*)\)/gu;
const MINOR = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'to', 'a', 'an', 'by', 'with', '&']);

function matchInitials(short: string, longWords: string[]): string | null {
  const letters = short.replace(/s$/, '').replace(/[^\p{L}]/gu, '').toLowerCase();
  // Take the shortest tail of words whose initials (allowing skipped minor words) spell the acronym.
  for (let start = longWords.length - 1; start >= 0; start--) {
    const tail = longWords.slice(start);
    const initials = tail.filter((w) => !MINOR.has(w.toLowerCase())).map((w) => w[0].toLowerCase()).join('');
    const withMinor = tail.map((w) => w[0].toLowerCase()).join('');
    if (initials === letters || withMinor === letters) {
      if (MINOR.has(tail[0].toLowerCase())) continue;
      return tail.join(' ');
    }
    if (initials.length > letters.length + 1) break;
  }
  // Compound words: "Deoxyribonucleic Acid (DNA)".
  const last2 = longWords.slice(-3);
  const joined = last2.join('').toLowerCase();
  if (letters.length >= 2 && joined.startsWith(letters[0]) && [...letters].every((ch) => joined.includes(ch))) {
    const first = last2.findIndex((w) => w[0].toLowerCase() === letters[0]);
    if (first >= 0) return last2.slice(first).join(' ');
  }
  return null;
}

export function findAcronyms(sentence: string): AcronymHit[] {
  const out: AcronymHit[] = [];
  for (const m of sentence.matchAll(ACRO_A)) {
    const long = matchInitials(m[2], m[1].trim().split(/\s+/));
    if (long) out.push({ short: m[2].replace(/s$/, ''), long });
  }
  for (const m of sentence.matchAll(ACRO_B)) {
    const ws = m[2].trim().split(/\s+/);
    const long = matchInitials(m[1], ws);
    if (long && long === ws.join(' ')) out.push({ short: m[1].replace(/s$/, ''), long });
  }
  return out;
}
