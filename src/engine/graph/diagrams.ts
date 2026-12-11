/**
 * Generates study diagrams from the concept graph: classification trees ("types of"),
 * structure trees ("parts of"), process chains ("leads to"), cause-and-effect views and comparisons.
 * Every box comes from a concept, and every line from a relation found in the text.
 */
import type { Concept, Relation, RelationType } from '../types';
import { conceptLabel, type ProjectView } from './view';

export type DiagramKind = 'types' | 'parts' | 'process' | 'effects' | 'compare';

export interface TreeNode {
  conceptId: string;
  label: string;
  note?: string;
  children: TreeNode[];
}

export interface Step {
  conceptId: string;
  label: string;
  note?: string;
  /** What this step needs, from "needs" relations. */
  inputs: { conceptId: string; label: string }[];
}

export interface Item {
  conceptId: string;
  label: string;
}

export interface Side {
  conceptId: string;
  label: string;
  note?: string;
  only: Item[];
}

interface Base {
  id: string;
  kind: DiagramKind;
  title: string;
  /** One sentence on what the diagram shows. */
  summary: string;
  conceptIds: string[];
  score: number;
}

export interface TreeDiagram extends Base {
  kind: 'types' | 'parts';
  root: TreeNode;
}

export interface ProcessDiagram extends Base {
  kind: 'process';
  steps: Step[];
}

export interface EffectsDiagram extends Base {
  kind: 'effects';
  center: Step;
  causes: Item[];
  effects: Item[];
}

export interface CompareDiagram extends Base {
  kind: 'compare';
  left: Side;
  right: Side;
  shared: Item[];
}

export type Diagram = TreeDiagram | ProcessDiagram | EffectsDiagram | CompareDiagram;

export const DIAGRAM_KINDS: Record<DiagramKind, { name: string; plural: string }> = {
  types: { name: 'Classification', plural: 'Classifications' },
  parts: { name: 'Structure', plural: 'Structures' },
  process: { name: 'Process', plural: 'Processes' },
  effects: { name: 'Cause and effect', plural: 'Causes and effects' },
  compare: { name: 'Comparison', plural: 'Comparisons' },
};

/** A definition shortened to fit in a box: "Amylase is an enzyme that…" becomes "An enzyme that…". */
export function gloss(c: Concept, max = 120): string | undefined {
  const d = c.definitions[0]?.text;
  if (!d) return undefined;
  const esc = c.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let t = d
    .replace(new RegExp(`^(?:the|a|an)?\\s*${esc}s?(?:\\s*\\([^)]*\\))?\\s*,?\\s*(?:is|are|refers to|means|is defined as|can be defined as|is known as|describes)\\s+`, 'i'), '')
    .replace(/^(?:defined as|called)\s+/i, '')
    .trim();
  if (t === d.trim() && /\b(?:is|are) called\b/i.test(d)) t = d.replace(/\s*,?\s*(?:is|are) called\b.*$/i, '').trim();
  t = t.replace(/[.;:]+$/, '');
  if (!t) return undefined;
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > max) t = t.slice(0, t.lastIndexOf(' ', max - 1)).replace(/[,;:]$/, '') + '…';
  return t;
}

function edgesOf(view: ProjectView, type: RelationType) {
  const out = new Map<string, Relation[]>(); // from -> relations
  const inn = new Map<string, Relation[]>(); // to -> relations
  for (const r of view.relations) {
    if (r.type !== type) continue;
    (out.get(r.from) ?? out.set(r.from, []).get(r.from)!).push(r);
    (inn.get(r.to) ?? inn.set(r.to, []).get(r.to)!).push(r);
  }
  return { out, inn };
}

const MAX_CHILDREN = 8;

function buildTree(view: ProjectView, rootId: string, childrenOf: Map<string, Relation[]>, seen: Set<string>, depth: number): TreeNode {
  const c = view.conceptById.get(rootId)!;
  seen.add(rootId);
  const kids = (childrenOf.get(rootId) ?? [])
    .map((r) => r.from)
    .filter((id) => !seen.has(id) && view.conceptById.has(id))
    .sort((a, b) => (view.conceptById.get(b)!.score ?? 0) - (view.conceptById.get(a)!.score ?? 0))
    .slice(0, MAX_CHILDREN);
  kids.forEach((id) => seen.add(id));
  return {
    conceptId: rootId,
    label: conceptLabel(c),
    note: gloss(c, depth === 0 ? 140 : 96),
    children: depth < 2 ? kids.map((id) => buildTree(view, id, childrenOf, seen, depth + 1)) : kids.map((id) => leaf(view, id)),
  };
}

function leaf(view: ProjectView, id: string): TreeNode {
  const c = view.conceptById.get(id)!;
  return { conceptId: id, label: conceptLabel(c), note: gloss(c, 96), children: [] };
}

function treeIds(t: TreeNode, out: string[] = []) {
  out.push(t.conceptId);
  t.children.forEach((k) => treeIds(k, out));
  return out;
}

function trees(view: ProjectView, kind: 'types' | 'parts'): TreeDiagram[] {
  const { inn } = edgesOf(view, kind === 'types' ? 'is_a' : 'part_of');
  const roots = [...inn.entries()]
    .filter(([id, rs]) => view.conceptById.has(id) && rs.filter((r) => view.conceptById.has(r.from)).length >= 2)
    .map(([id]) => id)
    .sort((a, b) => view.conceptById.get(b)!.score - view.conceptById.get(a)!.score);
  const out: TreeDiagram[] = [];
  const covered = new Set<string>();
  for (const id of roots) {
    const direct = inn.get(id)!.length;
    if (covered.has(id) && direct < 4) continue; // already shown inside a bigger tree
    const root = buildTree(view, id, inn, new Set(), 0);
    const ids = treeIds(root);
    if (ids.length < 3) continue;
    ids.slice(1).forEach((x) => covered.add(x));
    const c = view.conceptById.get(id)!;
    const label = conceptLabel(c);
    out.push({
      id: `${kind}:${id}`,
      kind,
      title: kind === 'types' ? `Types of ${lower(label)}` : `Parts of ${lower(label)}`,
      summary:
        kind === 'types'
          ? `${root.children.length} kinds of ${lower(label)} named in your sources${ids.length - 1 > root.children.length ? ', with their own subtypes' : ''}.`
          : `The parts of ${lower(label)} described in your sources.`,
      root,
      conceptIds: ids,
      score: c.score * 2 + ids.length / 10,
    });
  }
  return out.slice(0, 14);
}

function stepOf(view: ProjectView, id: string, needs: Map<string, Relation[]>): Step {
  const c = view.conceptById.get(id)!;
  return {
    conceptId: id,
    label: conceptLabel(c),
    note: gloss(c, 90),
    inputs: (needs.get(id) ?? [])
      .filter((r) => view.conceptById.has(r.to))
      .slice(0, 3)
      .map((r) => ({ conceptId: r.to, label: conceptLabel(view.conceptById.get(r.to)!) })),
  };
}

function processes(view: ProjectView): { chains: ProcessDiagram[]; effects: EffectsDiagram[] } {
  const { out, inn } = edgesOf(view, 'causes');
  const needs = edgesOf(view, 'needs').out;
  const next = (id: string) => (out.get(id) ?? []).map((r) => r.to).filter((t) => view.conceptById.has(t));

  // Longest simple paths, starting from steps nothing leads to (or from any step, for cycles).
  const starts = [...out.keys()].filter((id) => view.conceptById.has(id) && !(inn.get(id) ?? []).some((r) => view.conceptById.has(r.from)));
  const paths: string[][] = [];
  const walk = (path: string[]) => {
    if (paths.length > 400) return;
    const ns = next(path[path.length - 1]).filter((n) => !path.includes(n));
    if (!ns.length || path.length >= 8) {
      if (path.length >= 3) paths.push(path);
      return;
    }
    for (const n of ns.slice(0, 4)) walk([...path, n]);
  };
  for (const s of starts.length ? starts : [...out.keys()]) walk([s]);
  paths.sort((a, b) => b.length - a.length);
  const chains: ProcessDiagram[] = [];
  const used: string[][] = [];
  for (const p of paths) {
    const key = p.join('>');
    if (used.some((u) => u.join('>').includes(key))) continue; // part of a longer chain
    if (used.some((u) => p.filter((x) => u.includes(x)).length >= p.length - 1)) continue; // nearly the same
    used.push(p);
    const steps = p.map((id) => stepOf(view, id, needs));
    const first = steps[0].label;
    const last = steps[steps.length - 1].label;
    chains.push({
      id: `process:${p[0]}:${p[p.length - 1]}`,
      kind: 'process',
      title: `From ${lower(first)} to ${lower(last)}`,
      summary: `${steps.length} steps, each one leading to the next.`,
      steps,
      conceptIds: [...new Set([...p, ...steps.flatMap((s) => s.inputs.map((i) => i.conceptId))])],
      score: p.reduce((s, id) => s + view.conceptById.get(id)!.score, 0) + p.length / 4,
    });
    if (chains.length >= 10) break;
  }

  const effects: EffectsDiagram[] = [];
  const ids = new Set([...out.keys(), ...inn.keys()]);
  for (const id of ids) {
    if (!view.conceptById.has(id)) continue;
    const causes = (inn.get(id) ?? []).map((r) => r.from).filter((x) => view.conceptById.has(x));
    const fx = (out.get(id) ?? []).map((r) => r.to).filter((x) => view.conceptById.has(x));
    if (causes.length + fx.length < 3 || !causes.length || !fx.length) continue;
    const center = stepOf(view, id, needs);
    const item = (x: string): Item => ({ conceptId: x, label: conceptLabel(view.conceptById.get(x)!) });
    effects.push({
      id: `effects:${id}`,
      kind: 'effects',
      title: `What leads to ${lower(center.label)}, and what it leads to`,
      summary: `${causes.length} ${causes.length === 1 ? 'cause' : 'causes'} and ${fx.length} ${fx.length === 1 ? 'effect' : 'effects'} found in your sources.`,
      center,
      causes: causes.slice(0, 6).map(item),
      effects: fx.slice(0, 6).map(item),
      conceptIds: [id, ...causes.slice(0, 6), ...fx.slice(0, 6), ...center.inputs.map((i) => i.conceptId)],
      score: view.conceptById.get(id)!.score + (causes.length + fx.length) / 10,
    });
  }
  effects.sort((a, b) => b.score - a.score);
  return { chains, effects: effects.slice(0, 10) };
}

const NEIGHBOR_TYPES: RelationType[] = ['is_a', 'part_of', 'causes', 'needs', 'uses'];

function comparisons(view: ProjectView): CompareDiagram[] {
  const out: CompareDiagram[] = [];
  const seen = new Set<string>();
  const neighbors = (id: string, other: string) => {
    const m = new Set<string>();
    for (const r of view.byConcept.get(id) ?? []) {
      if (!NEIGHBOR_TYPES.includes(r.type)) continue;
      const n = r.from === id ? r.to : r.from;
      if (n !== other && view.conceptById.has(n)) m.add(n);
    }
    return m;
  };
  for (const r of view.relations) {
    if (r.type !== 'contrasts') continue;
    const key = [r.from, r.to].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const a = view.conceptById.get(r.from)!;
    const b = view.conceptById.get(r.to)!;
    const na = neighbors(a.id, b.id);
    const nb = neighbors(b.id, a.id);
    const shared = [...na].filter((x) => nb.has(x));
    const rank = (ids: string[]) =>
      ids
        .sort((x, y) => view.conceptById.get(y)!.score - view.conceptById.get(x)!.score)
        .slice(0, 5)
        .map((x) => ({ conceptId: x, label: conceptLabel(view.conceptById.get(x)!) }));
    const left: Side = { conceptId: a.id, label: conceptLabel(a), note: gloss(a, 150), only: rank([...na].filter((x) => !nb.has(x))) };
    const right: Side = { conceptId: b.id, label: conceptLabel(b), note: gloss(b, 150), only: rank([...nb].filter((x) => !na.has(x))) };
    if (!left.note && !right.note && !shared.length && !left.only.length && !right.only.length) continue;
    out.push({
      id: `compare:${key}`,
      kind: 'compare',
      title: `${left.label} and ${lower(right.label)}`,
      summary: shared.length ? `How they differ, and the ${shared.length === 1 ? 'idea' : `${shared.length} ideas`} they share.` : 'How the two differ.',
      left,
      right,
      shared: rank(shared),
      conceptIds: [a.id, b.id, ...left.only.map((i) => i.conceptId), ...right.only.map((i) => i.conceptId), ...shared],
      score: a.score + b.score + r.weight / 5,
    });
  }
  return out.sort((p, q) => q.score - p.score).slice(0, 12);
}

/** Every diagram the concept graph supports, best first within each kind. */
export function buildDiagrams(view: ProjectView): Diagram[] {
  const { chains, effects } = processes(view);
  return [
    ...trees(view, 'types').sort((a, b) => b.score - a.score),
    ...trees(view, 'parts').sort((a, b) => b.score - a.score),
    ...chains.sort((a, b) => b.score - a.score),
    ...effects,
    ...comparisons(view),
  ];
}

function lower(label: string) {
  // Keep acronyms and proper names as they are.
  return /^[A-Z]{2,}|^[A-Z][a-z]+\s[A-Z]/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}
