/**
 * Finds concept mentions in sentences and the relations between them,
 * using the phrasing textbooks use ("X is a type of Y", "X consists of Y", …).
 */
import type { RelationType } from '../types';
import type { Token } from './text';

export interface Mention {
  conceptId: string;
  startTok: number;
  endTok: number; // exclusive
  start: number; // char offsets
  end: number;
}

interface TrieEntry {
  lemmas: string[];
  conceptId: string;
}

/** Longest-match phrase matcher keyed on the first word's lemma. */
export class ConceptMatcher {
  private index = new Map<string, TrieEntry[]>();

  add(lemmaPhrase: string, conceptId: string) {
    const lemmas = lemmaPhrase.split(' ').filter(Boolean);
    if (!lemmas.length) return;
    const arr = this.index.get(lemmas[0]) ?? [];
    if (!arr.some((e) => e.lemmas.join(' ') === lemmas.join(' '))) arr.push({ lemmas, conceptId });
    arr.sort((a, b) => b.lemmas.length - a.lemmas.length);
    this.index.set(lemmas[0], arr);
  }

  find(tokens: Token[]): Mention[] {
    const out: Mention[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const cands = this.index.get(tokens[i].lemma);
      if (!cands) continue;
      for (const c of cands) {
        if (i + c.lemmas.length > tokens.length) continue;
        let ok = true;
        for (let k = 0; k < c.lemmas.length; k++) {
          if (tokens[i + k].lemma !== c.lemmas[k]) {
            ok = false;
            break;
          }
          if (k > 0 && tokens[i + k].start - tokens[i + k - 1].end > 2) {
            ok = false;
            break;
          }
        }
        if (ok) {
          const endTok = i + c.lemmas.length;
          out.push({ conceptId: c.conceptId, startTok: i, endTok, start: tokens[i].start, end: tokens[endTok - 1].end });
          i = endTok - 1;
          break;
        }
      }
    }
    return out;
  }
}

export interface RelationHit {
  from: string;
  to: string;
  type: RelationType;
}

const FILLER = /\b(also|often|usually|typically|mainly|primarily|generally|commonly|directly|indirectly|largely|partly|mostly|simply|actually|essentially|ultimately|eventually|then|therefore|thus|in turn|can|may|might|will|would|could|further)\b/g;
const DET = String.raw`(?:\s+(?:a|an|the|its|their|this|these|two|three|several|many|various|different|other|some|specific|particular|special))*`;

function cleanBetween(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b\w+ly\b/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type Rule = { re: RegExp; type: RelationType; reverse?: boolean };

/** Rules are matched against the cleaned text between two mentions (A … B). */
const RULES: Rule[] = [
  // A is a type of B
  { re: new RegExp(String.raw`^,?\s*(?:is|are|was|were|being)?${DET}\s*(?:type|kind|form|class|sort|example|subset|category|variety|branch|special case|subclass|subtype|instance|member)s?\s+of${DET}$`), type: 'is_a' },
  { re: new RegExp(String.raw`^,?\s*(?:a|an)\s+(?:type|kind|form|class|example)\s+of${DET}$`), type: 'is_a' },
  { re: /^,?\s*(?:and|or)\s+other$/, type: 'is_a' },
  { re: /^(?:is|are)\s+(?:a|an)$/, type: 'is_a' },
  // B such as A  (reverse: the later mention is the subtype)
  { re: /^,?\s*(?:such as|including|e\.g\.,?|for example,?|for instance,?|like|especially|particularly|namely)$/, type: 'is_a', reverse: true },
  // A is part of B
  { re: new RegExp(String.raw`^,?\s*(?:is|are|was|were|being|forms?|makes? up)?${DET}\s*(?:part|parts|component|components|constituent|constituents|element|elements|section|region|subunit|subunits|piece|stage|step|phase|layer)s?\s+of${DET}$`), type: 'part_of' },
  { re: new RegExp(String.raw`^,?\s*(?:is|are)\s+(?:found|located|present|contained|situated|stored)\s+(?:in|within|inside)${DET}$`), type: 'part_of' },
  // A consists of B  (reverse: B is part of A)
  { re: new RegExp(String.raw`^,?\s*(?:consists? of|consisting of|is composed of|are composed of|composed of|is made up of|are made up of|made up of|contains?|containing|comprises?|comprising|is comprised of|has|have|includes?|is divided into|are divided into|is formed from|are formed from)${DET}$`), type: 'part_of', reverse: true },
  // A leads to B
  { re: new RegExp(String.raw`^,?\s*(?:causes?|caused|causing|leads? to|led to|leading to|results? in|resulted in|resulting in|produces?|produced|producing|triggers?|triggered|induces?|induced|generates?|creates?|stimulates?|increases?|decreases?|reduces?|inhibits?|prevents?|promotes?|drives?|gives? rise to|is responsible for|are responsible for|affects?|influences?|controls?|regulates?|determines?|converts?|transforms?|releases?|forms?|activates?|blocks?|enables?|allows?)${DET}$`), type: 'causes' },
  // A is caused by B  (reverse)
  { re: new RegExp(String.raw`^,?\s*(?:is|are|was|were)\s+(?:caused|produced|triggered|induced|generated|controlled|regulated|determined|affected|influenced|formed|created|released|activated|inhibited|converted)\s+(?:by|from)${DET}$`), type: 'causes', reverse: true },
  { re: new RegExp(String.raw`^,?\s*(?:results? from|resulted from|arises? from|comes? from|derives? from|is derived from|are derived from|depends? upon)${DET}$`), type: 'causes', reverse: true },
  // A needs B
  { re: new RegExp(String.raw`^,?\s*(?:requires?|required|requiring|needs?|depends? on|relies? on|uses?|is based on|are based on|consumes?|absorbs?|takes? in|is powered by|is fuelled by|is fueled by)${DET}$`), type: 'needs' },
  { re: new RegExp(String.raw`^,?\s*(?:is|are)\s+(?:used|needed|required|essential|necessary)\s+(?:in|for|by)${DET}$`), type: 'needs', reverse: true },
  // A contrasts with B
  { re: /^,?\s*(?:differs? from|different from|is distinct from|are distinct from|versus|vs\.?|compared (?:to|with)|as opposed to|rather than|in contrast to|in contrast with|unlike|instead of|whereas|but not)$/, type: 'contrasts' },
];

/** Relations between mentions in one sentence. */
export function relationsInSentence(sentence: string, mentions: Mention[]): RelationHit[] {
  const out: RelationHit[] = [];
  if (mentions.length < 2) return out;
  const lower = sentence.toLowerCase();

  // "Unlike A, B …"
  if (/^\s*(unlike|in contrast to|compared (to|with))\b/.test(lower) && mentions[0].start < 25) {
    const a = mentions[0];
    const b = mentions.find((m) => m.start > lower.indexOf(',', a.end));
    if (b && b.conceptId !== a.conceptId) out.push({ from: b.conceptId, to: a.conceptId, type: 'contrasts' });
  }

  // "Types of B include A, C and D"
  const typesOf = /\b(types|kinds|forms|examples|classes|categories|varieties) of\s*$/;
  const handled = new Set<number>();
  for (let i = 0; i < mentions.length; i++) {
    const before = lower.slice(Math.max(0, mentions[i].start - 30), mentions[i].start);
    if (!typesOf.test(before)) continue;
    const after = lower.slice(mentions[i].end, mentions[i].end + 40);
    if (!/^\s*(include|includes|are|is|consist of)\b/.test(after)) continue;
    handled.add(i);
    for (let j = i + 1; j < mentions.length && j < i + 8; j++) {
      if (mentions[j].conceptId !== mentions[i].conceptId) out.push({ from: mentions[j].conceptId, to: mentions[i].conceptId, type: 'is_a' });
    }
  }

  // Pairwise: adjacent mentions, plus lists after a cue ("consists of A, B and C").
  for (let i = 0; i < mentions.length - 1; i++) {
    if (handled.has(i)) continue;
    const a = mentions[i];
    for (let j = i + 1; j < mentions.length && j <= i + 6; j++) {
      const b = mentions[j];
      if (a.conceptId === b.conceptId) continue;
      const raw = sentence.slice(a.end, j === i + 1 ? b.start : mentions[i + 1].start);
      if (raw.length > 70) break;
      let between = cleanBetween(raw);
      // Allow list continuations: "A consists of X, Y and B" -> reuse the cue that started the list.
      if (j > i + 1) {
        let listy = true;
        for (let k = i + 1; k < j; k++) {
          const gap = sentence.slice(mentions[k].end, mentions[k + 1].start);
          if (!/^\s*[,;]?\s*(?:and|or|as well as)?\s*(?:the|a|an)?\s*$/i.test(gap)) {
            listy = false;
            break;
          }
        }
        if (!listy) break;
        between = cleanBetween(sentence.slice(a.end, mentions[i + 1].start));
      }
      for (const rule of RULES) {
        if (rule.re.test(between)) {
          out.push(rule.reverse ? { from: b.conceptId, to: a.conceptId, type: rule.type } : { from: a.conceptId, to: b.conceptId, type: rule.type });
          break;
        }
      }
    }
  }
  return out;
}

/**
 * For a definition sentence "X is a/the Y …", returns Y's mention (the genus), if it comes right after the copula.
 */
export function genusOf(definition: string, termEndChar: number, mentions: Mention[], termId: string): string | null {
  const rest = definition.slice(termEndChar).toLowerCase();
  const m = rest.match(/^\s*(?:\([^)]*\)\s*)?,?\s*(?:is|are|refers to|means|is defined as|can be defined as)\s+(?:(?:a|an|the|any|one|those|that)\s+)?(?:(?:type|kind|form|class|sort|special|particular|specific|specialized|specialised|complex|simple|small|large|major|basic|fundamental|common|natural|biological|chemical|physical)\s+(?:of\s+)?)*/);
  if (!m) return null;
  const pos = termEndChar + m[0].length;
  const hit = mentions.find((x) => x.start >= pos - 1 && x.start <= pos + 2 && x.conceptId !== termId);
  return hit ? hit.conceptId : null;
}
