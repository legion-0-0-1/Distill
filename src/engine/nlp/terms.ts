/**
 * Key-term extraction: candidate phrases scored with frequency, spread across
 * sections (a TF-IDF flavour), casing and cohesion (YAKE-style features).
 */
import { ADJECTIVES, GENERIC, isBareVerb, isComparative, isFiniteVerb, isVerbForm, STOPWORDS, type Token } from './text';

export interface TermStat {
  key: string; // lemmatized phrase
  forms: Map<string, number>; // surface form -> count
  tf: number;
  sections: Set<string>;
  inHeading: boolean;
  capsCount: number;
  score: number;
}

function isContent(t: Token): boolean {
  if (t.stop) return false;
  if (t.lower.length < 2) return false;
  if (!/\p{L}/u.test(t.lower)) return false;
  return true;
}

function badEdge(t: Token): boolean {
  return t.stop || /ly$/.test(t.lower) || /^\d+$/.test(t.lower);
}

export class TermCounter {
  stats = new Map<string, TermStat>();
  wordTf = new Map<string, number>();
  totalWords = 0;

  addTokens(tokens: Token[], sectionKey: string, isHeading: boolean, sentenceStartIdx = 0) {
    this.totalWords += tokens.length;
    for (const t of tokens) if (isContent(t)) this.wordTf.set(t.lemma, (this.wordTf.get(t.lemma) ?? 0) + 1);

    for (let i = 0; i < tokens.length; i++) {
      const first = tokens[i];
      if (badEdge(first) || !isContent(first)) continue;
      let ofCount = 0;
      for (let n = 1; n <= 4 && i + n <= tokens.length; n++) {
        const last = tokens[i + n - 1];
        // Phrases may not jump across punctuation.
        if (n > 1) {
          const prev = tokens[i + n - 2];
          if (last.start - prev.end > 1) break;
        }
        if (last.stop) {
          if (last.lower === 'of' && n < 4 && ofCount === 0) {
            ofCount++;
            continue;
          }
          break;
        }
        if (badEdge(last) || !isContent(last)) {
          if (n === 1) break;
          continue;
        }
        const span = tokens.slice(i, i + n);
        const content = span.filter((t) => !t.stop);
        if (content.every((t) => GENERIC.has(t.lemma) || GENERIC.has(t.lower))) continue;
        // A verb anywhere but as a noun-like modifier means this is a clause, not a concept.
        if (span.some((t, k) => isFiniteVerb(t.lower) || (k === 0 && isVerbForm(t.lower)))) {
          if (isFiniteVerb(last.lower) || isVerbForm(first.lower)) break;
          continue;
        }
        if (/ing$/.test(first.lower)) {
          const stem = first.lower.replace(/ing$/, '');
          if (isVerbForm(stem) || isVerbForm(stem + 'e') || isVerbForm(stem.replace(/(.)\1$/, '$1'))) continue;
        }
        if (n > 1 && isComparative(first.lower)) continue;
        // "type of X", "number of X": the head noun is a generic word.
        if (n > 2 && span[1].lower === 'of' && (GENERIC.has(first.lemma) || GENERIC.has(first.lower))) continue;
        // Heading labels such as "Chapter 1 Cells" or "Section 2.3".
        if (span.some((t) => /^\d+(?:\.\d+)*$/.test(t.lower)) && (GENERIC.has(first.lemma) || GENERIC.has(first.lower))) continue;
        if (n === 1 && (/ed$/.test(first.lower) || GENERIC.has(first.lemma) || GENERIC.has(first.lower) || ADJECTIVES.has(first.lower))) continue;
        if (n > 1 && ADJECTIVES.has(last.lower)) continue;
        // Plural subject followed by a verb: "cells contain", "enzymes speed".
        if (n > 1 && isBareVerb(last.lower) && /s$/.test(span[n - 2].lower)) continue;
        if (n > 1 && (GENERIC.has(last.lemma) && GENERIC.has(first.lemma))) continue;
        const key = span.map((t) => t.lemma).join(' ');
        const surface = span.map((t) => t.word).join(' ');
        let st = this.stats.get(key);
        if (!st) {
          st = { key, forms: new Map(), tf: 0, sections: new Set(), inHeading: false, capsCount: 0, score: 0 };
          this.stats.set(key, st);
        }
        st.tf++;
        st.forms.set(surface, (st.forms.get(surface) ?? 0) + 1);
        st.sections.add(sectionKey);
        if (isHeading) st.inHeading = true;
        if (i > sentenceStartIdx && /^\p{Lu}/u.test(first.word)) st.capsCount++;
      }
    }
  }

  /** Scores every candidate, removes phrases swallowed by longer ones and returns the best. */
  rank(sectionCount: number, limit: number): TermStat[] {
    const minTf = this.totalWords < 4000 ? 2 : 3;
    const cands = [...this.stats.values()].filter((s) => s.tf >= minTf || (s.inHeading && s.tf >= 1));
    const maxTf = Math.max(1, ...cands.map((c) => c.tf));

    for (const c of cands) {
      const n = c.key.split(' ').length;
      const df = c.sections.size;
      const idf = Math.log((sectionCount + 1) / df) / Math.log(sectionCount + 1 || 2);
      const spread = Math.min(1, df / Math.max(2, sectionCount * 0.25));
      let cohesion = 1;
      if (n > 1) {
        const parts = c.key.split(' ').filter((w) => !STOPWORDS.has(w));
        const minPart = Math.min(...parts.map((p) => this.wordTf.get(p) ?? c.tf));
        cohesion = Math.min(1, (c.tf / Math.max(1, minPart)) * 2.5);
      }
      const caps = c.capsCount / c.tf;
      const lenBonus = n === 1 ? 0.75 : n === 2 ? 1.15 : n === 3 ? 1.05 : 0.9;
      c.score =
        (Math.log2(1 + c.tf) / Math.log2(1 + maxTf)) *
        (0.55 + 0.25 * idf + 0.2 * spread) *
        lenBonus *
        (0.5 + 0.5 * cohesion) *
        (1 + 0.25 * Math.min(1, caps)) *
        (c.inHeading ? 1.35 : 1);
    }

    // Drop a phrase when nearly all of its uses sit inside one longer phrase.
    const byKey = new Map(cands.map((c) => [c.key, c]));
    const removed = new Set<string>();
    for (const c of cands) {
      const ws = c.key.split(' ');
      if (ws.length < 2) continue;
      for (let len = 1; len < ws.length; len++) {
        for (let s = 0; s + len <= ws.length; s++) {
          const sub = byKey.get(ws.slice(s, s + len).join(' '));
          if (sub && c.tf / sub.tf > 0.75) removed.add(sub.key);
        }
      }
      // And the reverse: a longer phrase that is rare compared with its core.
    }
    return cands
      .filter((c) => !removed.has(c.key))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}
