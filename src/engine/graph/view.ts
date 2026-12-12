/**
 * Builds the "view" of a project with the person's edits applied,
 * and turns it into a mind-map tree (subject → topics → concepts → sub-concepts).
 */
import { capitalize } from '../nlp/text';
import type { Concept, Project, Relation, RelationType, Topic } from '../types';

export interface ProjectView {
  concepts: Concept[];
  conceptById: Map<string, Concept>;
  relations: Relation[];
  topics: Topic[];
  topicById: Map<string, Topic>;
  /** Relations touching each concept. */
  byConcept: Map<string, Relation[]>;
}

export function conceptLabel(c: Concept): string {
  return capitalize(c.label);
}

/** Applies hidden/renamed/added edits and an optional document filter. */
export function buildView(project: Project, docFilter?: Set<string> | null): ProjectView {
  const e = project.edits;
  const hidden = new Set(e.hiddenConcepts);
  const concepts: Concept[] = [];
  for (const c of project.concepts) {
    if (hidden.has(c.id)) continue;
    if (docFilter && docFilter.size && !c.occurrences.some((o) => docFilter.has(o.docId))) continue;
    const renamed = e.renamedConcepts[c.id];
    concepts.push({ ...c, label: renamed ?? c.label, starred: e.starred.includes(c.id) });
  }
  const conceptById = new Map(concepts.map((c) => [c.id, c]));
  const hiddenRel = new Set(e.hiddenRelations);
  const relations = [...project.relations, ...e.addedRelations].filter(
    (r) => !hiddenRel.has(r.id) && conceptById.has(r.from) && conceptById.has(r.to),
  );
  const topics = project.topics
    .map((t) => ({ ...t, name: e.renamedTopics[t.id] ?? t.name, conceptIds: t.conceptIds.filter((id) => conceptById.has(id)) }))
    .filter((t) => t.conceptIds.length);
  const byConcept = new Map<string, Relation[]>();
  for (const r of relations) {
    for (const id of [r.from, r.to]) {
      const arr = byConcept.get(id) ?? [];
      arr.push(r);
      byConcept.set(id, arr);
    }
  }
  return { concepts, conceptById, relations, topics, topicById: new Map(topics.map((t) => [t.id, t])), byConcept };
}

export interface MindNode {
  id: string;
  kind: 'root' | 'topic' | 'concept';
  label: string;
  conceptId?: string;
  topicId?: string;
  color: number;
  definition?: string;
  score: number;
  /** Relation that ties this node to its parent. */
  via?: RelationType | 'topic';
  children: MindNode[];
}

export interface CrossLink {
  id: string;
  from: string; // concept ids
  to: string;
  type: RelationType;
}

export interface MindTree {
  root: MindNode;
  crossLinks: CrossLink[];
  /** concept id -> tree node id */
  nodeOfConcept: Map<string, string>;
}

const TREE_PRIORITY: Partial<Record<RelationType, number>> = { is_a: 3, part_of: 2.6, causes: 1.2, needs: 1.1, uses: 1, contrasts: 0.6, related: 0.4 };

export function buildMindTree(view: ProjectView, subject: string): MindTree {
  const root: MindNode = { id: 'root', kind: 'root', label: subject, color: -1, score: 1, children: [] };
  const nodeOfConcept = new Map<string, string>();
  const treeEdges = new Set<string>();

  for (const topic of view.topics) {
    const members = new Set(topic.conceptIds);
    const parent = new Map<string, { id: string; via: RelationType }>();
    const isAncestor = (anc: string, node: string) => {
      let cur: string | undefined = node;
      for (let i = 0; i < 64 && cur; i++) {
        if (cur === anc) return true;
        cur = parent.get(cur)?.id;
      }
      return false;
    };

    // 1. Hierarchy from "is a" and "part of" (child -> parent).
    const hier = view.relations
      .filter((r) => (r.type === 'is_a' || r.type === 'part_of') && members.has(r.from) && members.has(r.to))
      .sort((a, b) => b.weight * (TREE_PRIORITY[b.type] ?? 1) - a.weight * (TREE_PRIORITY[a.type] ?? 1));
    for (const r of hier) {
      if (parent.has(r.from) || isAncestor(r.from, r.to)) continue;
      parent.set(r.from, { id: r.to, via: r.type });
    }

    // 2. Hang the remaining loose concepts under the most strongly linked, more important concept.
    const lead = topic.conceptIds[0];
    const score = (id: string) => view.conceptById.get(id)?.score ?? 0;
    for (const id of topic.conceptIds) {
      if (id === lead || parent.has(id)) continue;
      const rels = (view.byConcept.get(id) ?? []).filter((r) => {
        const other = r.from === id ? r.to : r.from;
        return members.has(other) && other !== id && score(other) >= score(id);
      });
      rels.sort((a, b) => b.weight * (TREE_PRIORITY[b.type] ?? 0.3) - a.weight * (TREE_PRIORITY[a.type] ?? 0.3));
      for (const r of rels) {
        const other = r.from === id ? r.to : r.from;
        if (isAncestor(id, other)) continue;
        // Avoid very deep chains of weak links.
        let depth = 0;
        for (let cur: string | undefined = other; cur && depth < 8; cur = parent.get(cur)?.id) depth++;
        if (depth > 4 && r.type !== 'is_a' && r.type !== 'part_of') continue;
        parent.set(id, { id: other, via: r.type });
        break;
      }
    }

    // 3. Materialize nodes. The topic node stands for its lead concept.
    const leadConcept = view.conceptById.get(lead)!;
    const topicNode: MindNode = {
      id: `t:${topic.id}`,
      kind: 'topic',
      label: capitalize(topic.name),
      conceptId: lead,
      topicId: topic.id,
      color: topic.color,
      definition: leadConcept.definitions[0]?.text,
      score: leadConcept.score,
      via: 'topic',
      children: [],
    };
    nodeOfConcept.set(lead, topicNode.id);
    const nodes = new Map<string, MindNode>([[lead, topicNode]]);
    for (const id of topic.conceptIds) {
      if (id === lead) continue;
      const c = view.conceptById.get(id)!;
      const n: MindNode = {
        id: `c:${id}`,
        kind: 'concept',
        label: conceptLabel(c),
        conceptId: id,
        topicId: topic.id,
        color: topic.color,
        definition: c.definitions[0]?.text,
        score: c.score,
        children: [],
      };
      nodes.set(id, n);
      nodeOfConcept.set(id, n.id);
    }
    for (const id of topic.conceptIds) {
      if (id === lead) continue;
      const n = nodes.get(id)!;
      const p = parent.get(id);
      // A concept whose parent chain does not reach the lead still belongs under the topic.
      const pn = p ? nodes.get(p.id) : undefined;
      if (pn && pn !== n) {
        n.via = p!.via;
        pn.children.push(n);
        treeEdges.add(pairKey(id, p!.id));
      } else {
        n.via = 'topic';
        topicNode.children.push(n);
      }
    }
    const sortRec = (n: MindNode) => {
      n.children.sort((a, b) => b.children.length - a.children.length || b.score - a.score);
      n.children.forEach(sortRec);
    };
    sortRec(topicNode);
    root.children.push(topicNode);
  }

  const crossLinks: CrossLink[] = [];
  for (const r of view.relations) {
    if (treeEdges.has(pairKey(r.from, r.to))) continue;
    if (!nodeOfConcept.has(r.from) || !nodeOfConcept.has(r.to)) continue;
    crossLinks.push({ id: r.id, from: r.from, to: r.to, type: r.type });
  }
  return { root, crossLinks, nodeOfConcept };
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/* ------------------------------------------------------------------ layout */

export interface PlacedNode {
  node: MindNode;
  x: number;
  y: number;
  width: number;
  height: number;
  side: 1 | -1 | 0;
  depth: number;
  parentId?: string;
  hiddenChildren: number;
}

export const NODE_SIZE = {
  root: { w: 240, h: 64 },
  topic: { w: 280, h: 112 },
  topicPlain: { w: 280, h: 56 },
  concept: { w: 260, h: 96 },
  conceptPlain: { w: 220, h: 40 },
};

export function nodeSize(n: MindNode, showDefinitions: boolean) {
  if (n.kind === 'root') return NODE_SIZE.root;
  const withDef = showDefinitions && !!n.definition;
  if (n.kind === 'topic') return withDef ? NODE_SIZE.topic : NODE_SIZE.topicPlain;
  return withDef ? NODE_SIZE.concept : NODE_SIZE.conceptPlain;
}

/** Balanced left/right mind-map layout with variable node heights. */
export function layoutMindTree(tree: MindTree, collapsed: Set<string>, showDefinitions: boolean): PlacedNode[] {
  const V_GAP = 22; // room for a relation tag on top of each card
  const H_GAP = 112; // fold button, spine, and the branch label
  const placed: PlacedNode[] = [];
  const kids = (n: MindNode) => (collapsed.has(n.id) ? [] : n.children);

  const heightCache = new Map<string, number>();
  const subtreeH = (n: MindNode): number => {
    const cached = heightCache.get(n.id);
    if (cached !== undefined) return cached;
    const own = nodeSize(n, showDefinitions).h;
    const ch = kids(n);
    const total = ch.length ? ch.reduce((s, c) => s + subtreeH(c), 0) + V_GAP * (ch.length - 1) : 0;
    const h = Math.max(own, total);
    heightCache.set(n.id, h);
    return h;
  };

  const countHidden = (n: MindNode): number => (collapsed.has(n.id) ? n.children.reduce((s, c) => s + 1 + countAll(c), 0) : 0);
  const countAll = (n: MindNode): number => n.children.reduce((s, c) => s + 1 + countAll(c), 0);

  const place = (n: MindNode, depth: number, side: 1 | -1, xEdge: number, top: number, parentId: string) => {
    const size = nodeSize(n, showDefinitions);
    const h = subtreeH(n);
    const y = top + h / 2 - size.h / 2;
    const x = side === 1 ? xEdge : xEdge - size.w;
    placed.push({ node: n, x, y, width: size.w, height: size.h, side, depth, parentId, hiddenChildren: countHidden(n) });
    let cursor = top + (h - (kids(n).reduce((s, c) => s + subtreeH(c), 0) + V_GAP * Math.max(0, kids(n).length - 1))) / 2;
    const childEdge = side === 1 ? x + size.w + H_GAP : x - H_GAP;
    for (const c of kids(n)) {
      place(c, depth + 1, side, childEdge, cursor, n.id);
      cursor += subtreeH(c) + V_GAP;
    }
  };

  const rootSize = NODE_SIZE.root;
  const root = tree.root;
  placed.push({ node: root, x: -rootSize.w / 2, y: -rootSize.h / 2, width: rootSize.w, height: rootSize.h, side: 0, depth: 0, hiddenChildren: countHidden(root) });
  if (collapsed.has(root.id)) return placed;

  // Split topics into two sides with similar total height (greedy, keeps order stable).
  const right: MindNode[] = [];
  const left: MindNode[] = [];
  let rh = 0;
  let lh = 0;
  for (const t of root.children) {
    const h = subtreeH(t) + V_GAP * 3;
    if (rh <= lh) {
      right.push(t);
      rh += h;
    } else {
      left.push(t);
      lh += h;
    }
  }
  const T_GAP = V_GAP * 3;
  const stack = (list: MindNode[], side: 1 | -1) => {
    const total = list.reduce((s, t) => s + subtreeH(t), 0) + T_GAP * Math.max(0, list.length - 1);
    let top = -total / 2;
    const edge = side === 1 ? rootSize.w / 2 + H_GAP : -rootSize.w / 2 - H_GAP;
    for (const t of list) {
      place(t, 1, side, edge, top, root.id);
      top += subtreeH(t) + T_GAP;
    }
  };
  stack(right, 1);
  stack(left, -1);
  return placed;
}

/** Ids of nodes to collapse by default so very large maps open readable. */
export function defaultCollapsed(tree: MindTree): Set<string> {
  const total = (n: MindNode): number => n.children.reduce((s, c) => s + 1 + total(c), 0);
  const all = total(tree.root);
  const out = new Set<string>();
  if (all <= 160) return out;
  for (const t of tree.root.children) for (const c of t.children) if (c.children.length) out.add(c.id);
  if (all > 600) for (const t of tree.root.children) if (t.children.length > 12) out.add(t.id);
  return out;
}
