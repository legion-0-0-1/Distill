/**
 * Draws a generated diagram as SVG. Layout is computed here from measured text,
 * so boxes fit their words and the same drawing can be saved as SVG or PNG.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { CompareDiagram, Diagram, EffectsDiagram, ProcessDiagram, Step, TreeDiagram, TreeNode } from '../../engine/graph/diagrams';

export const SANS = "'Atkinson Hyperlegible Next', Arial, sans-serif";
export const BOOK = "'Literata Variable', Georgia, serif";

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, size: number, weight: number, family: string) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * size * 0.55;
  measureCtx.font = `${weight} ${size}px ${family}`;
  return measureCtx.measureText(text).width;
}

function wrap(text: string, maxW: number, size: number, weight: number, family: string, maxLines = 4): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, size, weight, family) <= maxW || !line) line = next;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && textWidth(`${last}…`, size, weight, family) > maxW) last = last.slice(0, last.lastIndexOf(' ') > 0 ? last.lastIndexOf(' ') : last.length - 1);
    kept[maxLines - 1] = `${last.replace(/[,;:]$/, '')}…`;
    return kept;
  }
  return out;
}

interface Ctx {
  selected: string | null;
  onConcept: (id: string) => void;
  /** Running index for staggered entry animation. */
  seq: { n: number };
  uid: string;
  /** Width available on screen, so long processes wrap instead of scrolling. */
  width: number;
}

const PAD = 12;
const LABEL = { size: 14, lh: 18, weight: 700 };
const NOTE = { size: 12.5, lh: 17, weight: 400 };

interface BoxText {
  label: string[];
  note: string[];
  extra?: string[];
  w: number;
  h: number;
}

function measureBox(label: string, note: string | undefined, w: number, extra?: string, noteLines = 3): BoxText {
  const inner = w - PAD * 2;
  const l = wrap(label, inner, LABEL.size, LABEL.weight, SANS, 2);
  const n = note ? wrap(note, inner, NOTE.size, NOTE.weight, BOOK, noteLines) : [];
  const e = extra ? wrap(extra, inner, 11.5, 600, SANS, 2) : [];
  const h = PAD * 2 + l.length * LABEL.lh + (n.length ? 4 + n.length * NOTE.lh : 0) + (e.length ? 6 + e.length * 15 : 0);
  return { label: l, note: n, extra: e, w, h };
}

function Node({
  x,
  y,
  box,
  conceptId,
  ctx,
  accent,
  tone = 'plain',
  badge,
}: {
  x: number;
  y: number;
  box: BoxText;
  conceptId: string;
  ctx: Ctx;
  accent: string;
  tone?: 'plain' | 'root';
  badge?: string;
}) {
  const i = ctx.seq.n++;
  const sel = ctx.selected === conceptId;
  const root = tone === 'root';
  const fill = sel ? 'var(--marker-soft)' : root ? 'var(--ink)' : 'var(--sheet)';
  const ink = sel ? 'var(--marker-ink)' : root ? 'var(--sheet)' : 'var(--ink)';
  const soft = sel ? 'var(--marker-ink)' : root ? 'var(--rule-strong)' : 'var(--graphite)';
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      ctx.onConcept(conceptId);
    }
  };
  // Lay out the text lines top to bottom before drawing.
  const lines: { t: string; y: number; kind: 'l' | 'n' | 'e' }[] = [];
  let ty = y + PAD + 13;
  for (const t of box.label) {
    lines.push({ t, y: ty, kind: 'l' });
    ty += LABEL.lh;
  }
  if (box.note.length) ty += 4;
  for (const t of box.note) {
    lines.push({ t, y: ty, kind: 'n' });
    ty += NOTE.lh;
  }
  if (box.extra?.length) ty += 6;
  for (const t of box.extra ?? []) {
    lines.push({ t, y: ty - 2, kind: 'e' });
    ty += 15;
  }
  return (
    <g
      className="dg-node"
      style={{ animationDelay: `${120 + i * 55}ms` }}
      role="button"
      tabIndex={0}
      aria-label={box.label.join(' ')}
      onClick={() => ctx.onConcept(conceptId)}
      onKeyDown={onKey}
    >
      <rect x={x} y={y} width={box.w} height={box.h} rx={8} fill={fill} stroke={root ? 'var(--ink)' : sel ? 'var(--marker)' : 'var(--rule-strong)'} strokeWidth={1} />
      {!root && <rect x={x} y={y + 8} width={3} height={box.h - 16} rx={1.5} fill={accent} />}
      {badge && (
        <g>
          <circle cx={x} cy={y} r={11} fill="var(--marker)" stroke="var(--sheet)" strokeWidth={2} />
          <text x={x} y={y + 4} textAnchor="middle" fontFamily={SANS} fontSize={11.5} fontWeight={700} fill="var(--marker-ink)">
            {badge}
          </text>
        </g>
      )}
      {lines.map((ln, k) =>
        ln.kind === 'l' ? (
          <text key={k} x={x + PAD} y={ln.y} fontFamily={SANS} fontSize={LABEL.size} fontWeight={LABEL.weight} fill={ink}>
            {ln.t}
          </text>
        ) : ln.kind === 'n' ? (
          <text key={k} x={x + PAD} y={ln.y} fontFamily={BOOK} fontSize={NOTE.size} fill={soft}>
            {ln.t}
          </text>
        ) : (
          <text key={k} x={x + PAD} y={ln.y} fontFamily={SANS} fontSize={11.5} fontWeight={600} fill={root ? 'var(--rule-strong)' : 'var(--rel-needs)'}>
            {ln.t}
          </text>
        ),
      )}
    </g>
  );
}

function Link({ d, color, ctx, arrow = false, delay }: { d: string; color: string; ctx: Ctx; arrow?: boolean; delay?: number }) {
  const i = delay ?? ctx.seq.n;
  return (
    <path
      className="dg-link"
      style={{ animationDelay: `${80 + i * 55}ms` }}
      d={d}
      pathLength={1}
      fill="none"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      markerEnd={arrow ? `url(#${ctx.uid}-${color.replace(/\W/g, '')})` : undefined}
    />
  );
}

function ArrowDefs({ uid, colors }: { uid: string; colors: string[] }) {
  return (
    <defs>
      {colors.map((c) => (
        <marker key={c} id={`${uid}-${c.replace(/\W/g, '')}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,1 L9,5 L0,9 z" fill={c} />
        </marker>
      ))}
    </defs>
  );
}

/* Trees: classification and structure, read left to right. */
interface Placed {
  node: TreeNode;
  box: BoxText;
  x: number;
  y: number;
  kids: Placed[];
}

const COL_W = 232;
const ROOT_W = 264;
const COL_GAP = 64;
const ROW_GAP = 14;

function placeTree(node: TreeNode, depth: number, top: number): { p: Placed; height: number } {
  const w = depth === 0 ? ROOT_W : COL_W;
  const box = measureBox(node.label, node.note, w, undefined, depth === 0 ? 4 : 3);
  const x = depth === 0 ? 0 : ROOT_W + COL_GAP + (depth - 1) * (COL_W + COL_GAP);
  if (!node.children.length) return { p: { node, box, x, y: top, kids: [] }, height: box.h };
  let y = top;
  const kids: Placed[] = [];
  for (const c of node.children) {
    const r = placeTree(c, depth + 1, y);
    kids.push(r.p);
    y += r.height + ROW_GAP;
  }
  const block = y - ROW_GAP - top;
  if (box.h > block) {
    const shift = (box.h - block) / 2;
    const move = (p: Placed) => {
      p.y += shift;
      p.kids.forEach(move);
    };
    kids.forEach(move);
  }
  const first = kids[0];
  const last = kids[kids.length - 1];
  const mid = (first.y + first.box.h / 2 + last.y + last.box.h / 2) / 2;
  return { p: { node, box, x, y: mid - box.h / 2, kids }, height: Math.max(block, box.h) };
}

function TreeSvg({ d, ctx }: { d: TreeDiagram; ctx: Ctx }) {
  const { p, height } = placeTree(d.root, 0, 0);
  const color = d.kind === 'types' ? 'var(--rel-is_a)' : 'var(--rel-part_of)';
  let maxX = 0;
  const links: ReactNode[] = [];
  const nodes: ReactNode[] = [];
  const walk = (n: Placed, depth: number) => {
    maxX = Math.max(maxX, n.x + n.box.w);
    nodes.push(<Node key={n.node.conceptId + depth} x={n.x} y={n.y} box={n.box} conceptId={n.node.conceptId} ctx={ctx} accent={color} tone={depth === 0 ? 'root' : 'plain'} />);
    if (n.kids.length) {
      const x1 = n.x + n.box.w;
      const y1 = n.y + n.box.h / 2;
      const xm = x1 + COL_GAP / 2;
      const ys = n.kids.map((k) => k.y + k.box.h / 2);
      const r = 6;
      const parts = [`M${x1},${y1} H${xm}`];
      for (const [ki, k] of n.kids.entries()) {
        const yc = ys[ki];
        if (Math.abs(yc - y1) < 1) parts.push(`M${xm},${yc} H${k.x}`);
        else {
          const dir = yc > y1 ? 1 : -1;
          parts.push(`M${xm},${y1} V${yc - dir * r} Q${xm},${yc} ${xm + r},${yc} H${k.x}`);
        }
      }
      links.push(<Link key={`l${n.node.conceptId}`} d={parts.join(' ')} color={color} ctx={ctx} />);
      n.kids.forEach((k) => walk(k, depth + 1));
    }
  };
  walk(p, 0);
  return (
    <Frame w={maxX} h={height}>
      {links}
      {nodes}
    </Frame>
  );
}

/* Process: numbered steps, left to right, wrapping into rows. */
const STEP_W = 208;
const STEP_GAP = 58;

function needsText(s: Step) {
  return s.inputs.length ? `Needs ${s.inputs.map((i) => i.label.toLowerCase()).join(', ')}` : undefined;
}

function ProcessSvg({ d, ctx }: { d: ProcessDiagram; ctx: Ctx }) {
  const fit = Math.max(1, Math.floor((ctx.width - 46 + STEP_GAP) / (STEP_W + STEP_GAP)));
  const ideal = d.steps.length <= 4 ? d.steps.length : d.steps.length <= 6 ? 3 : 4;
  const perRow = Math.max(1, Math.min(ideal, fit));
  const boxes = d.steps.map((s) => measureBox(s.label, s.note, STEP_W, needsText(s), 3));
  const rows: number[][] = [];
  d.steps.forEach((_, i) => (rows[Math.floor(i / perRow)] ??= []).push(i));
  const ROW_SPACE = 56;
  const pos: { x: number; y: number }[] = [];
  let y = 14;
  for (const row of rows) {
    const h = Math.max(...row.map((i) => boxes[i].h));
    row.forEach((i, k) => pos.push({ x: 14 + k * (STEP_W + STEP_GAP), y: y + (h - boxes[i].h) / 2 }));
    y += h + ROW_SPACE;
  }
  const height = y - ROW_SPACE + 4;
  const width = 14 + perRow * STEP_W + (perRow - 1) * STEP_GAP + 4;
  const color = 'var(--rel-causes)';
  const links: ReactNode[] = [];
  for (let i = 0; i < d.steps.length - 1; i++) {
    const a = pos[i];
    const b = pos[i + 1];
    const ba = boxes[i];
    const bb = boxes[i + 1];
    let path: string;
    if (Math.floor(i / perRow) === Math.floor((i + 1) / perRow)) {
      path = `M${a.x + ba.w + 4},${a.y + ba.h / 2} H${b.x - 6}`;
    } else if (perRow === 1) {
      path = `M${a.x + ba.w / 2},${a.y + ba.h + 4} V${b.y - 6}`;
    } else {
      const yMid = a.y + ba.h + (b.y - (a.y + ba.h)) / 2;
      const r = 8;
      path = `M${a.x + ba.w / 2},${a.y + ba.h + 4} V${yMid - r} Q${a.x + ba.w / 2},${yMid} ${a.x + ba.w / 2 - r},${yMid} H${b.x + bb.w / 2 + r} Q${b.x + bb.w / 2},${yMid} ${b.x + bb.w / 2},${yMid + r} V${b.y - 6}`;
    }
    links.push(<Link key={i} d={path} color={color} ctx={ctx} arrow delay={i + 1} />);
  }
  return (
    <Frame w={width} h={height} defs={<ArrowDefs uid={ctx.uid} colors={[color]} />}>
      {links}
      {d.steps.map((s, i) => (
        <Node key={s.conceptId} x={pos[i].x} y={pos[i].y} box={boxes[i]} conceptId={s.conceptId} ctx={ctx} accent={color} badge={String(i + 1)} />
      ))}
    </Frame>
  );
}

/* Cause and effect: what leads in, the concept, what it leads to. */
function EffectsSvg({ d, ctx }: { d: EffectsDiagram; ctx: Ctx }) {
  const SIDE_W = 190;
  const CENTER_W = 250;
  const GAP = 76;
  const HEAD = 26;
  const left = d.causes.map((c) => measureBox(c.label, undefined, SIDE_W));
  const right = d.effects.map((c) => measureBox(c.label, undefined, SIDE_W));
  const center = measureBox(d.center.label, d.center.note, CENTER_W, needsText(d.center), 4);
  const colH = (bs: BoxText[]) => bs.reduce((s, b) => s + b.h, 0) + Math.max(0, bs.length - 1) * 12;
  const height = Math.max(colH(left), colH(right), center.h) + HEAD;
  const xC = SIDE_W + GAP;
  const xR = xC + CENTER_W + GAP;
  const yC = HEAD + (height - HEAD - center.h) / 2;
  const color = 'var(--rel-causes)';
  const stack = (bs: BoxText[]) => {
    let y = HEAD + (height - HEAD - colH(bs)) / 2;
    return bs.map((b) => {
      const at = y;
      y += b.h + 12;
      return at;
    });
  };
  const ly = stack(left);
  const ry = stack(right);
  const cy = yC + center.h / 2;
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} C${x1 + GAP / 2},${y1} ${x2 - GAP / 2},${y2} ${x2},${y2}`;
  return (
    <Frame w={xR + SIDE_W + 2} h={height + 2} defs={<ArrowDefs uid={ctx.uid} colors={[color]} />}>
      <text x={0} y={14} fontFamily={SANS} fontSize={12.5} fill="var(--graphite)">
        Leads to it
      </text>
      <text x={xR} y={14} fontFamily={SANS} fontSize={12.5} fill="var(--graphite)">
        It leads to
      </text>
      {left.map((b, i) => (
        <Link key={`a${i}`} d={curve(SIDE_W + 2, ly[i] + b.h / 2, xC - 6, cy)} color={color} ctx={ctx} arrow delay={i} />
      ))}
      {right.map((b, i) => (
        <Link key={`b${i}`} d={curve(xC + CENTER_W + 2, cy, xR - 6, ry[i] + b.h / 2)} color={color} ctx={ctx} arrow delay={left.length + i + 1} />
      ))}
      {d.causes.map((c, i) => (
        <Node key={c.conceptId} x={0} y={ly[i]} box={left[i]} conceptId={c.conceptId} ctx={ctx} accent={color} />
      ))}
      <Node x={xC} y={yC} box={center} conceptId={d.center.conceptId} ctx={ctx} accent={color} tone="root" />
      {d.effects.map((c, i) => (
        <Node key={c.conceptId} x={xR} y={ry[i]} box={right[i]} conceptId={c.conceptId} ctx={ctx} accent={color} />
      ))}
    </Frame>
  );
}

/* Comparison: a Venn diagram of their connections, then both definitions. */
function CompareSvg({ d, ctx }: { d: CompareDiagram; ctx: Ctx }) {
  const R = 158;
  const DIST = 196;
  const hasVenn = d.shared.length + d.left.only.length + d.right.only.length > 0;
  const W = 2 * R + DIST + 40;
  const cxL = 20 + R;
  const cxR = cxL + DIST;
  const top = 30;
  const cyV = top + R;
  const lc = 'var(--rel-is_a)';
  const rc = 'var(--rel-contrasts)';
  const lobe = (items: { conceptId: string; label: string }[], cx: number, maxW: number) => {
    const lh = 16;
    const gap = 7;
    const wrapped = items.map((it) => wrap(it.label, maxW, 12.5, 600, SANS, 2));
    const total = wrapped.reduce((h, ls) => h + ls.length * lh, 0) + Math.max(0, items.length - 1) * gap;
    let y = cyV - total / 2 + 12;
    return items.map((it, i) => {
      const sel = ctx.selected === it.conceptId;
      const k = ctx.seq.n++;
      const y0 = y;
      y += wrapped[i].length * lh + gap;
      return (
        <text
          key={it.conceptId}
          className="dg-node"
          style={{ animationDelay: `${300 + k * 45}ms` }}
          textAnchor="middle"
          fontFamily={SANS}
          fontSize={12.5}
          fontWeight={600}
          fill={sel ? 'var(--ink)' : 'var(--ink-soft)'}
          textDecoration={sel ? 'underline' : undefined}
          role="button"
          tabIndex={0}
          onClick={() => ctx.onConcept(it.conceptId)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && ctx.onConcept(it.conceptId)}
        >
          {wrapped[i].map((line, j) => (
            <tspan key={j} x={cx} y={y0 + j * lh}>
              {line}
            </tspan>
          ))}
        </text>
      );
    });
  };
  const defW = (W - 24) / 2;
  const defs = [d.left, d.right].map((s) => measureBox(s.label, s.note ?? 'No definition found in your sources.', defW, undefined, 6));
  const defTop = hasVenn ? top + 2 * R + 26 : 0;
  const height = defTop + Math.max(defs[0].h, defs[1].h) + 2;
  return (
    <Frame w={W} h={height}>
      {hasVenn && (
        <g>
          <circle className="dg-link-fade" cx={cxL} cy={cyV} r={R} fill={lc} fillOpacity={0.07} stroke={lc} strokeWidth={1.5} />
          <circle className="dg-link-fade" style={{ animationDelay: '120ms' }} cx={cxR} cy={cyV} r={R} fill={rc} fillOpacity={0.07} stroke={rc} strokeWidth={1.5} />
          <text x={cxL - 40} y={top - 10} textAnchor="middle" fontFamily={SANS} fontSize={14} fontWeight={700} fill={lc}>
            {wrap(d.left.label, 200, 14, 700, SANS, 1)[0]}
          </text>
          <text x={cxR + 40} y={top - 10} textAnchor="middle" fontFamily={SANS} fontSize={14} fontWeight={700} fill={rc}>
            {wrap(d.right.label, 200, 14, 700, SANS, 1)[0]}
          </text>
          {d.shared.length > 0 && (
            <text x={(cxL + cxR) / 2} y={top + 2 * R - 14} textAnchor="middle" fontFamily={SANS} fontSize={11.5} fill="var(--graphite)">
              Both
            </text>
          )}
          {lobe(d.left.only, cxL - (R - DIST / 2) + 4, DIST - 34)}
          {lobe(d.shared, (cxL + cxR) / 2, R * 2 - DIST - 14)}
          {lobe(d.right.only, cxR + (R - DIST / 2) - 4, DIST - 34)}
        </g>
      )}
      <Node x={0} y={defTop} box={defs[0]} conceptId={d.left.conceptId} ctx={ctx} accent={lc} />
      <Node x={defW + 24} y={defTop} box={defs[1]} conceptId={d.right.conceptId} ctx={ctx} accent={rc} />
    </Frame>
  );
}

function Frame({ w, h, children, defs }: { w: number; h: number; children: ReactNode; defs?: ReactNode }) {
  const M = 14;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${-M} ${-M} ${w + M * 2} ${h + M * 2}`}
      width={w + M * 2}
      height={h + M * 2}
      className="dg block max-w-none"
      style={{ fontKerning: 'normal' }}
    >
      {defs}
      {children}
    </svg>
  );
}

/** One generated diagram. Plays its drawing animation the first time it scrolls into view. */
export function DiagramSvg({ diagram, selected, onConcept }: { diagram: Diagram; selected: string | null; onConcept: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width / 40) * 40));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add('dg-play');
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const ctx: Ctx = { selected, onConcept, seq: { n: 0 }, uid: 'dg' + diagram.id.replace(/\W/g, ''), width };
  return (
    <div ref={ref} className="dg-wrap">
      {drawDiagram(diagram, ctx)}
    </div>
  );
}

function drawDiagram(d: Diagram, ctx: Ctx) {
  switch (d.kind) {
    case 'types':
    case 'parts':
      return <TreeSvg d={d} ctx={ctx} />;
    case 'process':
      return <ProcessSvg d={d} ctx={ctx} />;
    case 'effects':
      return <EffectsSvg d={d} ctx={ctx} />;
    case 'compare':
      return <CompareSvg d={d} ctx={ctx} />;
  }
}
