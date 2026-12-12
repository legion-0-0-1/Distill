/**
 * The full text of a project, sentence by sentence, and what can be read straight from it:
 * exact phrase search, formulas, figures with units, dates and lists.
 */
import { linesToBlocks } from './extract/layout';
import { lemma, splitSentences } from './nlp/text';
import type { ExtractedDoc, Source } from './types';

export interface TextSentence extends Source {
  /** Position in the whole project, in reading order. */
  order: number;
  section: string[];
  heading: boolean;
}

export function buildCorpus(docs: ExtractedDoc[]): TextSentence[] {
  const out: TextSentence[] = [];
  for (const d of docs) {
    for (const b of linesToBlocks(d)) {
      const heading = b.kind === 'heading';
      for (const sentence of heading ? [b.text] : splitSentences(b.text)) {
        out.push({ docId: d.docId, page: b.page, sentence, section: b.section, heading, order: out.length });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------- exact search */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EDGE_L = '(?<![\\p{L}\\p{N}])';
const EDGE_R = '(?![\\p{L}\\p{N}])';

export type Range = [number, number];
/** Finds every place a query occurs in a text. */
export type Finder = (text: string) => Range[];

/**
 * Whole words only, ignoring case, so "cell" does not match "cellulose".
 * With `forms`, other forms of the same words count too: "cell" also finds "cells".
 */
export function makeFinder(query: string, forms = false): Finder | null {
  const parts = query
    .replace(/["“”]/g, ' ')
    .replace(/[‘’]/g, "'")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return null;
  const left = /^[\p{L}\p{N}]/u.test(parts[0]) ? EDGE_L : '';
  const right = /[\p{L}\p{N}]$/u.test(parts[parts.length - 1]) ? EDGE_R : '';
  const literal = (w: string) => esc(w).replace(/'/g, "['‘’]").replace(/-/g, '[-‐‑–]');
  const body = parts.map((w) => {
    if (!forms || !/^\p{L}{3,}$/u.test(w)) return `(${literal(w)})`;
    // A loose stem here; the lemma check below decides.
    const stem = lemma(w.toLowerCase()).replace(/[ey]$/, '');
    return `(${esc(stem)}\\p{L}{0,4})`;
  });
  const re = new RegExp(left + body.join('[\\s\\u00ad]+') + right, 'giu');
  const want = parts.map((w) => lemma(w.toLowerCase()));
  return (text) => {
    const hits: Range[] = [];
    for (const m of text.matchAll(re)) {
      if (forms && want.some((w, i) => /^\p{L}{3,}$/u.test(parts[i]) && lemma(m[i + 1].toLowerCase()) !== w)) continue;
      hits.push([m.index, m.index + m[0].length]);
    }
    return hits;
  };
}

export interface Hit extends TextSentence {
  ranges: Range[];
}

export function searchCorpus(corpus: TextSentence[], find: Finder): Hit[] {
  const out: Hit[] = [];
  for (const s of corpus) {
    const ranges = find(s.sentence);
    if (ranges.length) out.push({ ...s, ranges });
  }
  return out;
}

/** When a phrase never occurs as typed: sentences holding all of its words, in any order. */
export function searchAllWords(corpus: TextSentence[], query: string, limit = 40): Hit[] {
  const finders = query.split(/\s+/).filter((w) => w.length > 2).map((w) => makeFinder(w, true)!);
  if (finders.length < 2) return [];
  const out: Hit[] = [];
  for (const s of corpus) {
    const ranges: Range[] = [];
    if (
      finders.every((f) => {
        const r = f(s.sentence);
        ranges.push(...r);
        return r.length > 0;
      })
    )
      out.push({ ...s, ranges: ranges.sort((a, b) => a[0] - b[0]) });
    if (out.length >= limit) break;
  }
  return out;
}

/* -------------------------------------------------------------------- facts */

export type FactKind = 'formula' | 'number' | 'date' | 'list';

export interface Fact extends TextSentence {
  id: string;
  kind: FactKind;
  /** The part that matters: the formula, the figure, the year, or the list's lead-in. */
  key: string;
  items?: string[];
  /** For sorting dates. */
  year?: number;
}

export const FACT_KINDS: Record<FactKind, string> = { formula: 'Formulas', number: 'Numbers', date: 'Dates', list: 'Lists' };

const LEAD_STOP = /^(?:is|are|was|were|be|by|as|formula|equation|relationship|law|using|use|where|that|so|then|thus|hence|therefore|find|calculate|calculated|gives?|have|has|get|and|if|when|with|from|for|following|this|which|states?|written|expressed)$/i;

/** Pulls "speed = distance ÷ time" or "6CO2 + 6H2O → C6H12O6 + 6O2" out of a sentence. */
export function findFormula(text: string): string | null {
  const m = /\s?(=|→|⟶|⇌|≈|∝)\s?/.exec(text);
  if (!m || m.index === 0) return null;
  const before = text.slice(0, m.index).split(/\s+/).filter(Boolean);
  const left: string[] = [];
  for (let i = before.length - 1; i >= 0 && left.length < 9; i--) {
    const w = before[i];
    if (/[:;.]$/.test(w) || (/,$/.test(w) && left.length) || LEAD_STOP.test(w)) break;
    left.unshift(w);
  }
  if (/^(?:the|a|an)$/i.test(left[0] ?? '')) left.shift();
  let right = text.slice(m.index + m[0].length);
  const end = right.search(/[;:]|,\s|\.\s|\.$|\s(?:where|when|if|so|which|because|and the|is|are)\s/);
  if (end >= 0) right = right.slice(0, end);
  right = right.trim();
  if (!left.length || !right || right.split(/\s+/).length > 14 || !/[\p{L}\p{N}]/u.test(right)) return null;
  const f = `${left.join(' ')} ${m[1]} ${right}`;
  return f.length > 110 || /https?:|[{}<>]|==/.test(f) ? null : f;
}

const UNIT =
  '(?:%|per ?cent|percent|°\\s?[CF]|degrees?|K|[kmcµμn]?m(?:\\/s²?|²|³)?|km\\/h|mph|miles?|[kmµμ]?g|tonnes?|[kMG]?J|kJ\\/mol|[kMG]?W|[km]?V|[km]?A|[kMG]?Hz|[kM]?Pa|N|Ω|ohms?|mol|[mdµμ]?[lL]|litres?|liters?|seconds?|minutes?|hours?|days?|weeks?|months?|years?|metres?|meters?|kilomet(?:re|er)s?|millimet(?:re|er)s?|nanomet(?:re|er)s?|micromet(?:re|er)s?|kilograms?|grams?|joules?|watts?|volts?|newtons?|million|billion|trillion|thousand|crores?|lakhs?|times)';
const NUMBER_RE = new RegExp(
  `(?<![\\p{L}\\p{N}.,])(?:[$€£₹]\\s?\\d[\\d,]*(?:\\.\\d+)?(?:\\s(?:thousand|million|billion|trillion|crores?|lakhs?))?|[−-]?\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:to|and|–|-)\\s?\\d[\\d,]*(?:\\.\\d+)?)?\\s?${UNIT})(?![\\p{L}\\p{N}])`,
  'u',
);
const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const DATE_RE = new RegExp(
  `\\b(?:(?:\\d{1,2}(?:st|nd|rd|th)?\\s)?${MONTH}(?:\\s\\d{1,2}(?:st|nd|rd|th)?,?)?\\s(1\\d{3}|20\\d{2})|(?:[Ii]n|[Ss]ince|[Bb]y|[Ff]rom|[Uu]ntil|[Bb]efore|[Aa]fter|[Dd]uring|[Bb]etween|[Aa]round|[Oo]f|[Cc]irca)\\s(?:the\\s)?(?:early\\s|late\\s|mid-?)?(1\\d{3}|20\\d{2})s?|(\\d{1,4})\\s(BC|BCE|AD|CE))(?![\\p{L}\\p{N}])`,
  'u',
);
const LIST_LEAD =
  /^(.{3,110}?\b(?:include|includes|including|such as|are|consists? of|comprises?|composed of|made up of|contains?|divided into|classified into|classified as|requires?|needs?|produces?)\b(?: the following)?\s*:?)\s+(.+)$/i;

/** "oxygen, water and light energy" → three items; null when it is not a plain list. */
function splitList(text: string): string[] | null {
  const t = text.replace(/[.!?]$/, '');
  if (/;/.test(t)) {
    const parts = t.split(/;\s*/).map((x) => x.replace(/^and\s+/i, '').trim()).filter(Boolean);
    return parts.length >= 3 ? parts : null;
  }
  if (!/,\s.*(?:,\s*|\s)(?:and|or)\s/.test(t)) return null;
  const parts = t.split(/,\s*(?:and\s+|or\s+)?|\s(?:and|or)\s(?=[^,]*$)/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 3 || parts.length > 12) return null;
  // Long or clause-like parts mean these commas join clauses, not items.
  if (parts.some((p) => p.split(/\s+/).length > 6 || /^(?:which|that|who|but|so|it|they|this|these|because|when|where|while|such as|including|like|especially|each|with|from|for)\b/i.test(p))) return null;
  return parts;
}

export function extractFacts(corpus: TextSentence[]): Fact[] {
  const out: Fact[] = [];
  const seen = new Set<string>();
  const add = (s: TextSentence, kind: FactKind, key: string, extra: Partial<Fact> = {}) => {
    const k = `${kind}|${key.toLowerCase()}|${kind === 'formula' ? '' : s.sentence}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ ...s, ...extra, id: `${kind}${s.order}`, kind, key });
  };
  for (const s of corpus) {
    if (s.heading || s.sentence.length < 8 || s.sentence.length > 420) continue;
    const t = s.sentence;
    const f = findFormula(t);
    if (f) add(s, 'formula', f);
    if (t.length < 20) continue;
    const d = DATE_RE.exec(t);
    if (d) {
      const year = d[4] ? Number(d[3]) * (/^B/.test(d[4]) ? -1 : 1) : Number(d[1] ?? d[2]);
      add(s, 'date', d[4] ? `${d[3]} ${d[4]}` : String(year), { year });
    }
    const n = NUMBER_RE.exec(t);
    if (n && !f) add(s, 'number', n[0].trim());
    const l = LIST_LEAD.exec(t);
    const items = l && splitList(l[2]);
    if (l && items) add(s, 'list', l[1].replace(/\s*:$/, ''), { items });
  }
  return out;
}
