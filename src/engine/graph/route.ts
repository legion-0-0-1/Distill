/**
 * Line routing for the mind map. Branches are drawn as brackets: one shared spine per parent and a
 * straight run into each child, so lines never bunch together and every child has room for its label.
 */
import { RELATION_LABELS, type Relation, type RelationType } from '../types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Distance from a parent's edge to its spine; leaves room for the fold button. */
export const SPINE = 34;

export function bracket(parent: Rect, child: Rect, side: 1 | -1): { path: string; labelX: number; labelY: number } {
  const x1 = side === 1 ? parent.x + parent.width : parent.x;
  const x2 = side === 1 ? child.x : child.x + child.width;
  const y1 = parent.y + parent.height / 2;
  const y2 = child.y + child.height / 2;
  const spine = x1 + side * SPINE;
  const label = { labelX: (spine + x2) / 2, labelY: y2 };
  const dy = y2 - y1;
  if (Math.abs(dy) < 1) return { path: `M${x1},${y1} H${x2}`, ...label };
  const r = Math.min(8, Math.abs(dy) / 2);
  const down = Math.sign(dy);
  return {
    path: `M${x1},${y1} H${spine - side * r} Q${spine},${y1} ${spine},${y1 + down * r} V${y2 - down * r} Q${spine},${y2} ${spine + side * r},${y2} H${x2}`,
    ...label,
  };
}

/** A link between two cards that are not parent and child. `portA` shifts where it leaves the first card. */
export function crossPath(a: Rect, b: Rect, outer: 1 | -1, portA = 0): string {
  const ya = a.y + a.height / 2 + portA;
  // Arrive below the middle, where the branch line comes in.
  const yb = b.y + b.height / 2 + Math.min(14, b.height * 0.25);
  const gapRight = b.x - (a.x + a.width);
  const gapLeft = a.x - (b.x + b.width);
  if (gapRight > 20 || gapLeft > 20) {
    const dir = gapRight > 20 ? 1 : -1;
    const x1 = dir === 1 ? a.x + a.width : a.x;
    const x2 = dir === 1 ? b.x : b.x + b.width;
    const c = Math.max(36, Math.abs(x2 - x1) * 0.45) * dir;
    return `M${x1},${ya} C${x1 + c},${ya} ${x2 - c},${yb} ${x2},${yb}`;
  }
  // Same column: bow out to the side, into the gap between columns.
  const x1 = outer === 1 ? a.x + a.width : a.x;
  const x2 = outer === 1 ? b.x + b.width : b.x;
  const c = outer * Math.min(110, 40 + Math.abs(yb - ya) * 0.12);
  return `M${x1},${ya} C${x1 + c},${ya} ${x2 + c},${yb} ${x2},${yb}`;
}

/** Evenly spaced exits along a card's edge, so several links do not leave from one point. */
export function ports(count: number, height: number): number[] {
  const step = Math.min(12, (height - 16) / Math.max(1, count));
  return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * step);
}

const STRENGTH: RelationType[] = ['is_a', 'part_of', 'causes', 'needs', 'contrasts', 'uses', 'related'];

/** Several links between the same two concepts, strongest first, without the ones a stronger link implies. */
export function mergeTypes<T extends { type: RelationType }>(links: T[]): T[] {
  const seen = new Set<RelationType>();
  const sorted = [...links]
    .sort((a, b) => STRENGTH.indexOf(a.type) - STRENGTH.indexOf(b.type))
    .filter((l) => !seen.has(l.type) && (seen.add(l.type), true));
  const strong = sorted.filter((l) => l.type !== 'uses' && l.type !== 'related');
  return strong.length ? strong : sorted.slice(0, 1);
}

/** How `id` relates to the concept at the other end, reading from `id`: "is part of", "includes". */
export function phraseFrom(r: Pick<Relation, 'from' | 'type'>, id: string): string {
  return r.from === id ? RELATION_LABELS[r.type].verb : RELATION_LABELS[r.type].inverse;
}
