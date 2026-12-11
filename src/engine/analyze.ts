/**
 * The analysis pipeline: extracted documents in, a complete knowledge base out.
 * Pure and synchronous apart from progress callbacks, so it runs in a Web Worker.
 */
import Graph from 'graphology';
import louvain from 'graphology-communities-louvain';
import pagerank from 'graphology-metrics/centrality/pagerank';
import { linesToBlocks } from './extract/layout';
import { findAcronyms, findDefinitions } from './nlp/definitions';
import { ConceptMatcher, genusOf, relationsInSentence, type Mention } from './nlp/relations';
import { TermCounter } from './nlp/terms';
import { textRank } from './nlp/textrank';
import {
  capitalize,
  displayLabel,
  GENERIC,
  hashId,
  phraseKey,
  splitSentences,
  STOPWORDS,
  tokenize,
  words,
  type Token,
} from './nlp/text';
import {
  SCHEMA_VERSION,
  emptyEdits,
  type Block,
  type Card,
  type Chunk,
  type Concept,
  type Definition,
  type DocMeta,
  type ExtractedDoc,
  type Figure,
  type KeySentence,
  type Project,
  type Relation,
  type RelationType,
  type Source,
  type Topic,
} from './types';

export interface AnalyzeInput {
  projectId: string;
  name: string;
  createdAt: string;
  docs: { extracted: ExtractedDoc; meta: DocMeta }[];
  previous?: Project | null;
}

export type ProgressFn = (stage: string, fraction: number) => void;

interface SentRec {
  id: string;
  docId: string;
  page: number;
  section: string[];
  sectionKey: string;
  text: string;
  tokens: Token[];
  blockStart: boolean;
  boldLead?: string;
  heading: boolean;
}

interface Cand {
  key: string;
  forms: Map<string, number>;
  aliases: Set<string>; // display strings
  aliasKeys: Set<string>;
  defs: Definition[];
  termScore: number;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_MENTIONS = 12;
const MAX_EVIDENCE = 4;

export function analyze(input: AnalyzeInput, progress: ProgressFn = () => {}): Project {
  const now = new Date().toISOString();

  // 1. Blocks and sentences ---------------------------------------------------
  progress('Reading the structure', 0.02);
  const sentences: SentRec[] = [];
  const blocksByDoc = new Map<string, Block[]>();
  for (const { extracted } of input.docs) {
    const blocks = linesToBlocks(extracted);
    blocksByDoc.set(extracted.docId, blocks);
    const hasHeadings = blocks.some((b) => b.kind === 'heading');
    let idx = 0;
    for (const b of blocks) {
      const sectionKey =
        extracted.docId + '|' + (hasHeadings ? b.section.slice(0, 2).join(' > ') : `p${Math.floor((b.page - 1) / 5)}`);
      if (b.kind === 'heading') {
        sentences.push({
          id: hashId(`${extracted.docId}:h:${idx++}:${b.text}`),
          docId: b.docId,
          page: b.page,
          section: b.section,
          sectionKey,
          text: b.text,
          tokens: tokenize(b.text),
          blockStart: true,
          heading: true,
        });
        continue;
      }
      const parts = splitSentences(b.text);
      parts.forEach((text, k) => {
        sentences.push({
          id: hashId(`${extracted.docId}:s:${idx++}:${text.slice(0, 80)}`),
          docId: b.docId,
          page: b.page,
          section: b.section,
          sectionKey,
          text,
          tokens: tokenize(text),
          blockStart: k === 0,
          boldLead: k === 0 ? b.boldLead : undefined,
          heading: false,
        });
      });
    }
  }
  const body = sentences.filter((s) => !s.heading);
  const totalWords = body.reduce((n, s) => n + s.tokens.length, 0);
  progress('Counting key terms', 0.15);

  // 2. Key terms --------------------------------------------------------------
  const counter = new TermCounter();
  for (const s of sentences) counter.addTokens(s.tokens, s.sectionKey, s.heading);
  const sectionCount = new Set(sentences.map((s) => s.sectionKey)).size;
  const termLimit = Math.round(Math.min(300, Math.max(40, 30 + Math.sqrt(totalWords) * 0.9)));
  const ranked = counter.rank(sectionCount, termLimit);

  // 3. Definitions and acronyms ----------------------------------------------
  progress('Finding definitions', 0.3);
  const cands = new Map<string, Cand>();
  const getCand = (key: string): Cand => {
    let c = cands.get(key);
    if (!c) {
      c = { key, forms: new Map(), aliases: new Set(), aliasKeys: new Set(), defs: [], termScore: 0 };
      cands.set(key, c);
    }
    return c;
  };
  const maxTermScore = ranked[0]?.score || 1;
  for (const t of ranked) {
    const c = getCand(t.key);
    c.termScore = t.score / maxTermScore;
    for (const [f, n] of t.forms) c.forms.set(f, n);
  }

  const acronyms = new Map<string, string>(); // short key -> long key
  const acronymLabels = new Map<string, { short: string; long: string }>();
  for (const s of body) {
    for (const a of findAcronyms(s.text)) {
      const sk = phraseKey(a.short);
      const lk = phraseKey(a.long);
      if (!sk || !lk || sk === lk) continue;
      acronyms.set(sk, lk);
      acronymLabels.set(sk, a);
    }
    const hits = findDefinitions(s.text, s.boldLead, s.blockStart);
    for (const h of hits) {
      const key = phraseKey(h.term);
      if (!key) continue;
      const stat = counter.stats.get(key);
      const tf = stat?.tf ?? 1;
      // Weak "X is a …" patterns need the term to matter elsewhere in the text.
      // …unless it opens a paragraph, which is where textbooks put their definitions.
      const accept = h.confidence >= 0.8 || (h.confidence >= 0.5 && (tf >= 2 || cands.has(key) || s.blockStart));
      if (!accept) continue;
      const single = !key.includes(' ');
      if (single && (GENERIC.has(key) || STOPWORDS.has(key))) continue;
      const c = getCand(key);
      c.forms.set(h.term, (c.forms.get(h.term) ?? 0) + 2);
      if (h.alias) {
        c.aliases.add(h.alias);
        const ak = phraseKey(h.alias);
        if (ak && ak !== key) c.aliasKeys.add(ak);
      }
      const def: Definition = {
        id: hashId(`${s.id}:${key}`),
        docId: s.docId,
        page: s.page,
        sentence: s.text,
        text: h.text,
        pattern: h.pattern,
        confidence: h.confidence,
      };
      if (!c.defs.some((d) => d.text === def.text)) c.defs.push(def);
    }
  }

  // Merge acronyms and aliases into the long form.
  const redirect = new Map<string, string>(); // key -> canonical key
  const canonical = (k: string) => {
    let cur = k;
    for (let i = 0; i < 5 && redirect.has(cur); i++) cur = redirect.get(cur)!;
    return cur;
  };
  for (const [sk, lk] of acronyms) {
    const labels = acronymLabels.get(sk)!;
    const shortC = cands.get(sk);
    const longC = cands.get(lk);
    if (!shortC && !longC) continue;
    const target = longC ?? getCand(lk);
    if (!longC) target.forms.set(labels.long, 1);
    target.aliases.add(labels.short);
    target.aliasKeys.add(sk);
    if (shortC && shortC !== target) {
      for (const d of shortC.defs) target.defs.push(d);
      for (const a of shortC.aliases) target.aliases.add(a);
      target.termScore = Math.max(target.termScore, shortC.termScore);
      // Keep the short form as the label when it is what the text actually uses.
      const shortTf = counter.stats.get(sk)?.tf ?? 0;
      const longTf = counter.stats.get(lk)?.tf ?? 0;
      if (shortTf > longTf * 3) {
        target.forms = new Map([[labels.short, shortTf]]);
        target.aliases.delete(labels.short);
        target.aliases.add(labels.long);
      }
      cands.delete(sk);
      redirect.set(sk, lk);
    }
  }
  for (const c of [...cands.values()]) {
    for (const ak of c.aliasKeys) {
      const other = cands.get(ak);
      if (other && other !== c && other.defs.length <= c.defs.length) {
        for (const d of other.defs) c.defs.push(d);
        c.termScore = Math.max(c.termScore, other.termScore);
        cands.delete(ak);
        redirect.set(ak, c.key);
      }
    }
  }

  // 4. Concepts and matcher ---------------------------------------------------
  progress('Linking concepts', 0.45);
  const conceptByKey = new Map<string, Concept>();
  const matcher = new ConceptMatcher();
  for (const c of cands.values()) {
    if (!c.forms.size) continue;
    const id = 'c' + hashId(c.key);
    let label = displayLabel(c.forms);
    // Capitalized only because it starts sentences: show it in lowercase.
    const caps = counter.stats.get(c.key)?.capsCount ?? 0;
    if (caps === 0 && /^\p{Lu}\p{Ll}/u.test(label) && label.slice(1) === label.slice(1).toLowerCase()) label = label.toLowerCase();
    c.defs.sort((a, b) => b.confidence - a.confidence);
    const concept: Concept = {
      id,
      label,
      aliases: [...c.aliases].filter((a) => a.toLowerCase() !== label.toLowerCase()),
      definitions: c.defs.slice(0, 5),
      mentions: [],
      mentionCount: 0,
      occurrences: [],
      score: c.termScore,
      topicId: '',
    };
    conceptByKey.set(c.key, concept);
    matcher.add(c.key, id);
    for (const ak of c.aliasKeys) matcher.add(ak, id);
  }
  const conceptById = new Map([...conceptByKey.values()].map((c) => [c.id, c]));

  // 5. Mentions and relations ---------------------------------------------------
  const relMap = new Map<string, Relation>();
  const addRel = (from: string, to: string, type: RelationType, src: Source, w = 1) => {
    if (from === to) return;
    const key = `${from}|${to}|${type}`;
    let r = relMap.get(key);
    if (!r) {
      r = { id: 'r' + hashId(key), from, to, type, evidence: [], weight: 0 };
      relMap.set(key, r);
    }
    r.weight += w;
    if (r.evidence.length < MAX_EVIDENCE && !r.evidence.some((e) => e.sentence === src.sentence)) r.evidence.push(src);
  };
  const cooc = new Map<string, { w: number; src: Source }>();
  const occ = new Map<string, Map<string, Set<number>>>(); // concept -> doc -> pages
  const sectionConcepts = new Map<string, Map<string, number>>();

  const defSentenceOwner = new Map<string, string[]>(); // sentence text -> concept ids defined by it
  for (const c of conceptById.values()) {
    for (const d of c.definitions) {
      const arr = defSentenceOwner.get(d.sentence) ?? [];
      arr.push(c.id);
      defSentenceOwner.set(d.sentence, arr);
    }
  }

  const step = Math.max(1, Math.floor(sentences.length / 20));
  sentences.forEach((s, i) => {
    if (i % step === 0) progress('Linking concepts', 0.45 + 0.25 * (i / sentences.length));
    const mentions = matcher.find(s.tokens);
    if (!mentions.length) return;
    const src: Source = { docId: s.docId, page: s.page, sentence: s.text };
    const secMap = sectionConcepts.get(s.sectionKey) ?? new Map<string, number>();
    sectionConcepts.set(s.sectionKey, secMap);
    for (const m of mentions) {
      const c = conceptById.get(m.conceptId)!;
      c.mentionCount++;
      if (!s.heading && c.mentions.length < MAX_MENTIONS && !c.mentions.some((x) => x.sentence === s.text)) c.mentions.push(src);
      let byDoc = occ.get(c.id);
      if (!byDoc) occ.set(c.id, (byDoc = new Map()));
      let pages = byDoc.get(s.docId);
      if (!pages) byDoc.set(s.docId, (pages = new Set()));
      pages.add(s.page);
      secMap.set(c.id, (secMap.get(c.id) ?? 0) + 1);
    }
    if (s.heading) return;

    for (const r of relationsInSentence(s.text, mentions)) addRel(r.from, r.to, r.type, src);

    // Definition sentences: genus ("X is a Y") and the concepts used to define X.
    const owners = defSentenceOwner.get(s.text);
    if (owners) {
      for (const ownerId of owners) {
        const own = mentions.find((m) => m.conceptId === ownerId);
        const genus = own ? genusOf(s.text, own.end, mentions, ownerId) : null;
        if (genus) addRel(ownerId, genus, 'is_a', src, 2);
        for (const m of mentions) if (m.conceptId !== ownerId && m.conceptId !== genus) addRel(ownerId, m.conceptId, 'uses', src);
      }
    }

    const uniq = [...new Set(mentions.map((m: Mention) => m.conceptId))].slice(0, 8);
    for (let a = 0; a < uniq.length; a++)
      for (let b = a + 1; b < uniq.length; b++) {
        const key = uniq[a] < uniq[b] ? `${uniq[a]}|${uniq[b]}` : `${uniq[b]}|${uniq[a]}`;
        const cur = cooc.get(key);
        if (cur) cur.w++;
        else cooc.set(key, { w: 1, src });
      }
  });

  // Drop concepts that never actually appear in the text.
  for (const c of [...conceptById.values()]) if (c.mentionCount === 0) conceptById.delete(c.id);
  for (const c of conceptById.values()) {
    const byDoc = occ.get(c.id);
    c.occurrences = byDoc ? [...byDoc.entries()].map(([docId, pages]) => ({ docId, pages: [...pages].sort((a, b) => a - b) })) : [];
  }

  // Resolve contradictions: keep the stronger of A is_a B / B is_a A.
  const typed = [...relMap.values()].filter((r) => conceptById.has(r.from) && conceptById.has(r.to));
  const relations: Relation[] = [];
  const pairHasTyped = new Set<string>();
  for (const r of typed) {
    if (r.type === 'is_a' || r.type === 'part_of') {
      const rev = relMap.get(`${r.to}|${r.from}|${r.type}`);
      if (rev && (rev.weight > r.weight || (rev.weight === r.weight && rev.from < r.from))) continue;
    }
    relations.push(r);
    pairHasTyped.add(r.from < r.to ? `${r.from}|${r.to}` : `${r.to}|${r.from}`);
  }
  const minCooc = body.length > 3000 ? 3 : 2;
  const related = [...cooc.entries()]
    .filter(([k, v]) => v.w >= minCooc && !pairHasTyped.has(k))
    .map(([k, v]) => {
      const [a, b] = k.split('|');
      return { a, b, ...v };
    })
    .filter((x) => conceptById.has(x.a) && conceptById.has(x.b))
    .sort((x, y) => y.w - x.w);
  const relatedCount = new Map<string, number>();
  for (const x of related) {
    const na = relatedCount.get(x.a) ?? 0;
    const nb = relatedCount.get(x.b) ?? 0;
    if (na >= 8 || nb >= 8) continue;
    relatedCount.set(x.a, na + 1);
    relatedCount.set(x.b, nb + 1);
    relations.push({ id: 'r' + hashId(`${x.a}|${x.b}|related`), from: x.a, to: x.b, type: 'related', evidence: [x.src], weight: x.w });
  }

  // 6. Importance and topics ---------------------------------------------------
  progress('Grouping topics', 0.75);
  const g = new Graph({ type: 'undirected', allowSelfLoops: false });
  for (const id of conceptById.keys()) g.addNode(id);
  const pairW = new Map<string, number>();
  const bump = (a: string, b: string, w: number) => {
    if (a === b) return;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    pairW.set(k, (pairW.get(k) ?? 0) + w);
  };
  for (const r of relations) {
    const base = r.type === 'is_a' || r.type === 'part_of' ? 4 : r.type === 'related' ? 0.6 : r.type === 'uses' ? 1.5 : 3;
    bump(r.from, r.to, base * Math.log2(1 + r.weight));
  }
  for (const secMap of sectionConcepts.values()) {
    const top = [...secMap.entries()].filter(([id]) => conceptById.has(id)).sort((a, b) => b[1] - a[1]);
    const anchors = top.slice(0, 2).map(([id]) => id);
    for (const [id] of top.slice(0, 40)) for (const a of anchors) bump(id, a, 0.5);
  }
  for (const [k, w] of pairW) {
    const [a, b] = k.split('|');
    g.addEdge(a, b, { weight: w });
  }

  const pr = g.size ? pagerank(g, { getEdgeWeight: 'weight' }) : {};
  const prVals = Object.values(pr).sort((a, b) => a - b);
  const prRank = (v: number) => (prVals.length ? prVals.filter((x) => x <= v).length / prVals.length : 0);
  for (const c of conceptById.values()) {
    const def = c.definitions.length ? Math.min(1, c.definitions[0].confidence + 0.1) : 0;
    c.score = Math.round((0.5 * prRank(pr[c.id] ?? 0) + 0.3 * Math.min(1, c.score) + 0.2 * def) * 1000) / 1000;
  }

  let communities: Record<string, number> = {};
  if (g.order > 0) {
    const n = g.order;
    const run = (resolution: number) => louvain(g, { getEdgeWeight: 'weight', resolution, rng: mulberry32(42) });
    communities = run(1);
    const count = new Set(Object.values(communities)).size;
    if (n > 40 && count < 3) communities = run(1.6);
    else if (count > Math.max(8, Math.sqrt(n) * 1.4)) communities = run(0.7);
  }
  // Attach tiny groups to the neighbour group they are most tied to.
  const members = new Map<number, string[]>();
  for (const [id, cm] of Object.entries(communities)) {
    const arr = members.get(cm) ?? [];
    arr.push(id);
    members.set(cm, arr);
  }
  const minSize = conceptById.size > 30 ? 3 : 1;
  for (const [cm, ids] of [...members.entries()]) {
    if (ids.length >= minSize) continue;
    const tally = new Map<number, number>();
    for (const id of ids)
      g.forEachEdge(id, (_e, attr, s, t) => {
        const other = s === id ? t : s;
        const oc = communities[other];
        if (oc !== cm && (members.get(oc)?.length ?? 0) >= minSize) tally.set(oc, (tally.get(oc) ?? 0) + attr.weight);
      });
    const best = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
    const target = best ? best[0] : -1;
    for (const id of ids) communities[id] = target;
    members.delete(cm);
    if (target >= 0) members.get(target)!.push(...ids);
    else members.set(-1, [...(members.get(-1) ?? []), ...ids]);
  }

  const topics: Topic[] = [];
  const sortedGroups = [...members.entries()]
    .map(([cm, ids]) => ({ cm, ids: ids.filter((id) => conceptById.has(id)) }))
    .filter((x) => x.ids.length)
    .map((x) => ({ ...x, total: x.ids.reduce((s, id) => s + conceptById.get(id)!.score, 0) }))
    .sort((a, b) => (a.cm === -1 ? 1 : b.cm === -1 ? -1 : b.total - a.total));
  sortedGroups.forEach((grp, i) => {
    const ids = grp.ids.sort((a, b) => conceptById.get(b)!.score - conceptById.get(a)!.score);
    const lead = conceptById.get(ids[0])!;
    const id = grp.cm === -1 ? 't-other' : 't' + lead.id.slice(1);
    const name = grp.cm === -1 ? 'Other concepts' : capitalize(lead.label);
    topics.push({ id, name, conceptIds: ids, color: i % 12 });
    for (const cid of ids) conceptById.get(cid)!.topicId = id;
  });

  // 7. Key sentences -----------------------------------------------------------
  progress('Picking key points', 0.85);
  const keySentences: KeySentence[] = [];
  const bySection = new Map<string, SentRec[]>();
  for (const s of body) {
    const arr = bySection.get(s.sectionKey) ?? [];
    arr.push(s);
    bySection.set(s.sectionKey, arr);
  }
  const conceptLemmaSet = new Set<string>();
  for (const k of conceptByKey.keys()) for (const w of k.split(' ')) conceptLemmaSet.add(w);
  for (const group of bySection.values()) {
    for (let off = 0; off < group.length; off += 250) {
      const part = group.slice(off, off + 250);
      const sets = part.map((s) => new Set(s.tokens.filter((t) => !t.stop && t.lower.length > 2).map((t) => t.lemma)));
      const scores = textRank(sets);
      const max = Math.max(...scores, 1e-9);
      const cand = part
        .map((s, i) => ({ s, score: scores[i] / max, wc: s.tokens.length }))
        .filter(
          ({ s, wc }) =>
            wc >= 8 && wc <= 70 && !/\?\s*$/.test(s.text) && !/^(fig(ure)?|table|source|see|note)\b/i.test(s.text) && /[.!]["”)]?$/.test(s.text),
        )
        .map((x) => {
          const hits = x.s.tokens.filter((t) => conceptLemmaSet.has(t.lemma)).length;
          return { ...x, score: x.score * (1 + Math.min(0.5, hits * 0.08)) };
        })
        .sort((a, b) => b.score - a.score);
      const k = Math.min(5, Math.max(1, Math.round(part.length * 0.1)));
      for (const { s, score } of cand.slice(0, k)) {
        keySentences.push({ id: 'k' + s.id, docId: s.docId, page: s.page, sentence: s.text, section: s.section, score: Math.round(score * 1000) / 1000 });
      }
    }
  }
  keySentences.sort((a, b) => (a.docId === b.docId ? 0 : a.docId < b.docId ? -1 : 1));

  // 8. Chunks for retrieval / AI export ----------------------------------------
  const chunks: Chunk[] = [];
  for (const [docId, blocks] of blocksByDoc) {
    let buf = '';
    let page = 0;
    let section = '';
    const flush = () => {
      if (buf.trim().length > 40) chunks.push({ id: 'h' + hashId(`${docId}:${page}:${buf.slice(0, 60)}`), docId, page, section, text: buf.trim() });
      buf = '';
    };
    for (const b of blocks) {
      if (b.kind === 'heading') {
        flush();
        section = [...b.section, b.text].join(' > ');
        continue;
      }
      if (!buf) page = b.page;
      if (buf.length + b.text.length > 1200 && buf.length > 300) {
        flush();
        page = b.page;
      }
      buf += (buf ? '\n' : '') + b.text;
    }
    flush();
  }

  // 9. Study cards ---------------------------------------------------------------
  progress('Making study cards', 0.93);
  const prevCards = new Map((input.previous?.cards ?? []).map((c) => [c.id, c]));
  const nowIso = now;
  const blankSchedule = { due: nowIso, stability: 0, difficulty: 0, elapsedDays: 0, scheduledDays: 0, learningSteps: 0, reps: 0, lapses: 0, state: 0 };
  const cards: Card[] = [];
  const conceptsRanked = [...conceptById.values()].sort((a, b) => b.score - a.score);
  for (const c of conceptsRanked.slice(0, 400)) {
    const d = c.definitions[0];
    if (!d) continue;
    const id = 'd' + c.id.slice(1);
    const prev = prevCards.get(id);
    const card: Card = {
      ...(prev ?? blankSchedule),
      id,
      conceptId: c.id,
      kind: 'definition',
      front: c.label,
      back: d.text,
      source: { docId: d.docId, page: d.page, sentence: d.sentence },
    };
    cards.push(card);
  }
  const topKeys = [...keySentences].sort((a, b) => b.score - a.score).slice(0, 200);
  const keyMatcherTargets = conceptsRanked.slice(0, 200);
  for (const k of topKeys) {
    const toks = tokenize(k.sentence);
    const ms = matcher.find(toks).filter((m) => keyMatcherTargets.some((c) => c.id === m.conceptId));
    if (!ms.length) continue;
    const m = ms.sort((a, b) => conceptById.get(b.conceptId)!.score - conceptById.get(a.conceptId)!.score)[0];
    const answer = k.sentence.slice(m.start, m.end);
    if (answer.length < 3) continue;
    const id = 'z' + hashId(k.id);
    const prev = prevCards.get(id);
    cards.push({
      ...(prev ?? blankSchedule),
      id,
      conceptId: m.conceptId,
      kind: 'cloze',
      front: k.sentence.slice(0, m.start) + '_____' + k.sentence.slice(m.end),
      back: answer,
      source: { docId: k.docId, page: k.page, sentence: k.sentence },
    });
  }

  // Figures: link each to the concepts its caption, labels, nearby text and references mention.
  const figures: Figure[] = [];
  const liveIds = new Set(conceptsRanked.map((c) => c.id));
  for (const d of input.docs) {
    for (const f of d.extracted.figures ?? []) {
      const score = new Map<string, number>();
      const bump = (text: string | undefined, w: number) => {
        if (!text) return;
        for (const m of matcher.find(tokenize(text))) if (liveIds.has(m.conceptId)) score.set(m.conceptId, (score.get(m.conceptId) ?? 0) + w);
      };
      bump(f.caption, 4);
      bump(f.inner, 2);
      bump(f.context, 1);
      const num = f.label?.match(/\s(\S+)$/)?.[1];
      if (num) {
        const ref = new RegExp(`\\b(?:fig(?:ure)?s?\\.?|${f.label!.split(' ')[0]})\\s*${num.replace(/[.\-–]/g, '[.\\-–]')}(?![\\d.])`, 'i');
        for (const s of sentences) if (s.docId === f.docId && ref.test(s.text)) bump(s.text, 2);
      }
      const conceptIds = [...score.entries()]
        .sort((a, b) => b[1] - a[1] || (conceptById.get(b[0])?.score ?? 0) - (conceptById.get(a[0])?.score ?? 0))
        .slice(0, 8)
        .map(([id]) => id);
      figures.push({ ...f, conceptIds });
    }
  }

  progress('Done', 1);
  const prevEdits = input.previous?.edits ?? emptyEdits();
  return {
    version: SCHEMA_VERSION,
    id: input.projectId,
    name: input.name,
    createdAt: input.createdAt,
    updatedAt: now,
    docs: input.docs.map((d) => d.meta),
    concepts: conceptsRanked,
    relations,
    topics,
    keySentences,
    chunks,
    cards,
    edits: prevEdits,
    stats: { sentences: body.length, words: totalWords },
    figures,
    sync: input.previous?.sync,
  };
}

/** Convenience for tests and the worker: words in a string. */
export const countWords = (s: string) => words(s).length;
