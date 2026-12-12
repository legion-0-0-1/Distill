/** Writes practice tests from the definitions and links in a project. Every answer has a page to check. */
import { mergeTypes } from './graph/route';
import { conceptLabel, type ProjectView } from './graph/view';
import { lemma } from './nlp/text';
import { RELATION_LABELS, type Concept, type Source } from './types';

export type Question = { id: string; conceptId: string; source?: Source } & (
  | { kind: 'choice'; prompt: string; options: { id: string; label: string }[]; answer: string }
  | { kind: 'type'; prompt: string; accept: string[]; answer: string }
  | { kind: 'truefalse'; prompt: string; answer: 'true' | 'false'; correction: string }
);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "chromosomes" → "chromosome", "types of cell" → "type of cell". Leaves "photosynthesis" and "glass" alone. */
export function singular(name: string): string {
  const [head, ...rest] = name.split(/(?= of )/);
  const one = head.replace(/\p{L}+$/u, (w) => {
    if (w.length <= 3 || w === w.toUpperCase() || !/[^siu]s$/i.test(w)) return w;
    const base = lemma(w.toLowerCase());
    return /^\p{Lu}/u.test(w) ? base.charAt(0).toUpperCase() + base.slice(1) : base;
  });
  return [one, ...rest].join('');
}

/** Blanks a concept's own name out of its definition, whether the text uses one or many. */
export function blankOut(text: string, c: Concept): string {
  let t = text;
  const forms = new Set([c.label, ...c.aliases].flatMap((f) => [f, singular(f)]));
  for (const f of [...forms].sort((a, b) => b.length - a.length)) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(f)}(?:s|es)?(?![\\p{L}\\p{N}])`, 'giu'), '_____');
  return t;
}

export function shuffle<T>(arr: T[], rand = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
const singulars = (s: string) => [s, s.replace(/s$/, ''), s.replace(/es$/, ''), s.replace(/ies$/, 'y')];

/** Accepts plurals, missing hyphens, and one slip in longer words. */
export function isRightAnswer(given: string, accept: string[]): boolean {
  const g = fold(given);
  if (!g) return false;
  return accept.some((a) => {
    const t = fold(a);
    return singulars(g).some((x) => singulars(t).includes(x)) || (t.length >= 7 && Math.abs(g.length - t.length) <= 1 && withinOneEdit(g, t));
  });
}

function withinOneEdit(a: string, b: string): boolean {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const ra = a.slice(i);
  const rb = b.slice(i);
  return ra.slice(1) === rb || ra === rb.slice(1) || ra.slice(1) === rb.slice(1) || (ra.length === rb.length && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}

export function buildTest(view: ProjectView, count: number, topicId: string | null, rand = Math.random): Question[] {
  const inScope = (c: Concept) => !topicId || c.topicId === topicId;
  const defined = view.concepts.filter((c) => c.definitions.length);
  const usable = shuffle(
    defined.filter((c) => {
      // Needs a blank to fill, and enough words around it to work out the answer.
      const text = blankOut(c.definitions[0].text, c);
      return inScope(c) && text.includes('_____') && text.replace(/_+/g, '').trim().length > 20;
    }),
    rand,
  );
  const out: Question[] = [];

  const definitionQs = usable.map((c, i): Question => {
    const d = c.definitions[0];
    const base = { id: `q-${c.id}`, conceptId: c.id, source: d, prompt: blankOut(d.text, c) };
    if (i % 2 === 1 || defined.length < 4) return { ...base, kind: 'type', accept: [c.label, ...c.aliases], answer: conceptLabel(c) };
    const near = shuffle(defined.filter((x) => x.id !== c.id && x.topicId === c.topicId), rand);
    const far = shuffle(defined.filter((x) => x.id !== c.id && x.topicId !== c.topicId), rand);
    const options = shuffle([c, ...[...near, ...far].slice(0, 3)], rand).map((x) => ({ id: x.id, label: conceptLabel(x) }));
    return { ...base, kind: 'choice', options, answer: c.id };
  });

  // True or false, from links the text states outright. False ones only ever reverse a "type of" or "part of"
  // link, which cannot be true. Swapping in another concept could be true without the text saying so.
  const pairs = new Map<string, typeof view.relations>();
  for (const r of view.relations) {
    if (!['is_a', 'part_of', 'causes', 'needs'].includes(r.type)) continue;
    const key = [r.from, r.to].sort().join('|');
    pairs.set(key, [...(pairs.get(key) ?? []), r]);
  }
  const linkQs: Question[] = [];
  for (const rs of shuffle([...pairs.values()], rand)) {
    const r = mergeTypes(rs)[0];
    const a = view.conceptById.get(r.from)!;
    const b = view.conceptById.get(r.to)!;
    if (!inScope(a) && !inScope(b)) continue;
    const say = (x: Concept, y: Concept) => {
      const first = singular(conceptLabel(x));
      const second = singular(conceptLabel(y).toLowerCase() === y.label.toLowerCase() ? y.label : conceptLabel(y));
      return `${first.charAt(0).toUpperCase() + first.slice(1)} ${RELATION_LABELS[r.type].verb} ${second}.`;
    };
    const isFalse = (r.type === 'is_a' || r.type === 'part_of') && rand() < 0.6;
    linkQs.push({
      id: `t-${r.id}`,
      conceptId: inScope(a) ? a.id : b.id,
      source: r.evidence[0],
      kind: 'truefalse',
      prompt: isFalse ? say(b, a) : say(a, b),
      answer: isFalse ? 'false' : 'true',
      correction: say(a, b),
    });
  }

  // Roughly one true-or-false for every three definition questions, filling up from whichever has more.
  const wantLinks = Math.min(linkQs.length, Math.max(Math.round(count / 4), count - definitionQs.length));
  out.push(...definitionQs.slice(0, count - wantLinks), ...linkQs.slice(0, wantLinks));
  return shuffle(out.slice(0, count), rand);
}

export function isCorrect(q: Question, given: string | undefined): boolean {
  if (!given) return false;
  return q.kind === 'type' ? isRightAnswer(given, q.accept) : given === q.answer;
}
