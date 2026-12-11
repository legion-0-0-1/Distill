/**
 * Finds figures on a PDF page without any image recognition: it replays the page's drawing
 * instructions to see where pictures are placed and where lines and shapes cluster into a diagram,
 * then reads the caption printed next to them and crops that part of the rendered page.
 */
import * as pdfjs from 'pdfjs-dist';
import type { Box, FigureMeta, Line } from '../types';
import { hashId } from '../nlp/text';

type Matrix = [number, number, number, number, number, number];

interface Region extends Box {
  images: number;
  paths: number;
  imageArea: number;
}

export interface TextBox {
  str: string;
  x: number;
  y: number; // top of the text
  w: number;
  h: number;
}

export interface FigureCandidate {
  box: Box;
  kind: 'image' | 'drawing';
}

const OPS = pdfjs.OPS;

function mul(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function boxOf(m: Matrix, x0: number, y0: number, x1: number, y1: number): Box {
  const pts = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const area = (b: Box) => Math.max(0, b.w) * Math.max(0, b.h);

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const MAX_PATHS = 25000;

/** Where pictures and drawings sit on the page, in page points from the top-left. */
export function findFigureRegions(
  ops: { fnArray: number[]; argsArray: unknown[] },
  viewport: { width: number; height: number; transform: number[] },
  text: TextBox[],
): FigureCandidate[] {
  const pageW = viewport.width;
  const pageH = viewport.height;
  const pageArea = pageW * pageH;
  let ctm = viewport.transform.slice(0, 6) as Matrix;
  const stack: Matrix[] = [];
  const pieces: { box: Box; image: boolean }[] = [];
  let inAnnotation = 0;

  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] as unknown[] | null;
    switch (fn) {
      case OPS.save:
        stack.push(ctm);
        break;
      case OPS.restore:
        ctm = stack.pop() ?? ctm;
        break;
      case OPS.transform:
        ctm = mul(ctm, args as unknown as Matrix);
        break;
      case OPS.paintFormXObjectBegin: {
        stack.push(ctm);
        const m = args?.[0] as number[] | null;
        if (m && m.length === 6) ctm = mul(ctm, m as Matrix);
        break;
      }
      case OPS.paintFormXObjectEnd:
        ctm = stack.pop() ?? ctm;
        break;
      case OPS.beginGroup: {
        stack.push(ctm);
        const g = args?.[0] as { matrix?: number[] } | undefined;
        if (g?.matrix && g.matrix.length === 6) ctm = mul(ctm, g.matrix as Matrix);
        break;
      }
      case OPS.endGroup:
        ctm = stack.pop() ?? ctm;
        break;
      case OPS.beginAnnotation:
        inAnnotation++;
        break;
      case OPS.endAnnotation:
        inAnnotation = Math.max(0, inAnnotation - 1);
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        if (!inAnnotation) pieces.push({ box: boxOf(ctm, 0, 0, 1, 1), image: true });
        break;
      case OPS.constructPath: {
        if (inAnnotation || pieces.length > MAX_PATHS) break;
        const mm = args?.[2] as ArrayLike<number> | null | undefined;
        if (!mm || mm.length < 4 || !Number.isFinite(mm[0]) || mm[0] > mm[2]) break;
        pieces.push({ box: boxOf(ctm, mm[0], mm[1], mm[2], mm[3]), image: false });
        break;
      }
    }
  }
  if (pieces.length > MAX_PATHS) return [];

  // Drop what cannot be part of a figure: page frames and backgrounds, specks, and lines of text underlining.
  const usable = pieces.filter(({ box, image }) => {
    if (box.x > pageW || box.y > pageH || box.x + box.w < 0 || box.y + box.h < 0) return false;
    const a = area(box);
    if (a > pageArea * 0.7) return false;
    if (image) return box.w >= 24 && box.h >= 24;
    return box.w > 0.5 || box.h > 0.5;
  });
  if (!usable.length) return [];

  // Group pieces that touch or nearly touch.
  const GAP = 9;
  const n = usable.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const order = [...usable.keys()].sort((a, b) => usable[a].box.x - usable[b].box.x);
  for (let oi = 0; oi < n; oi++) {
    const a = usable[order[oi]].box;
    for (let oj = oi + 1; oj < n; oj++) {
      const b = usable[order[oj]].box;
      if (b.x > a.x + a.w + GAP) break;
      if (b.y <= a.y + a.h + GAP && a.y <= b.y + b.h + GAP) parent[find(order[oi])] = find(order[oj]);
    }
  }
  const groups = new Map<number, Region>();
  for (let i = 0; i < n; i++) {
    const { box, image } = usable[i];
    const root = find(i);
    const g = groups.get(root);
    if (!g) {
      groups.set(root, { ...box, images: image ? 1 : 0, paths: image ? 0 : 1, imageArea: image ? area(box) : 0 });
      continue;
    }
    const x1 = Math.max(g.x + g.w, box.x + box.w);
    const y1 = Math.max(g.y + g.h, box.y + box.h);
    g.x = Math.min(g.x, box.x);
    g.y = Math.min(g.y, box.y);
    g.w = x1 - g.x;
    g.h = y1 - g.y;
    if (image) {
      g.images++;
      g.imageArea += area(box);
    } else g.paths++;
  }

  const out: FigureCandidate[] = [];
  for (const g of groups.values()) {
    // Clip to the page.
    const x0 = Math.max(0, g.x);
    const y0 = Math.max(0, g.y);
    const box = { x: x0, y: y0, w: Math.min(pageW, g.x + g.w) - x0, h: Math.min(pageH, g.y + g.h) - y0 };
    const a = area(box);
    if (box.w < 48 || box.h < 36 || a < pageArea * 0.012 || a > pageArea * 0.8) continue;
    if (box.w > pageW * 0.92 && box.h > pageH * 0.6) continue; // a page border or full-page background
    const hasImage = g.images > 0 && g.imageArea > a * 0.25;
    if (!hasImage) {
      if (g.paths < 6) continue; // a box or a rule, not a diagram
      // A shaded box around a paragraph is full of text; a diagram is mostly lines and space.
      const textArea = text.reduce((s, t) => s + overlap(t, box), 0);
      if (textArea > a * 0.28) continue;
      if (box.h < 50 && box.w > pageW * 0.5) continue; // a banner
    }
    out.push({ box, kind: hasImage ? 'image' : 'drawing' });
  }

  // Merge figures that overlap each other (a photo with drawn labels around it).
  out.sort((p, q) => p.box.y - q.box.y);
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i].box;
      const b = out[j].box;
      if (overlap({ x: a.x - 6, y: a.y - 6, w: a.w + 12, h: a.h + 12 }, b) > 0) {
        const x1 = Math.max(a.x + a.w, b.x + b.w);
        const y1 = Math.max(a.y + a.h, b.y + b.h);
        out[i] = {
          box: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: x1 - Math.min(a.x, b.x), h: y1 - Math.min(a.y, b.y) },
          kind: out[i].kind === 'image' || out[j].kind === 'image' ? 'image' : 'drawing',
        };
        out.splice(j, 1);
        j = i;
      }
    }
  }
  return out.slice(0, 12);
}

const CAPTION_RE = /^(fig(?:ure)?s?\.?|diagram|illustration|chart|graph|plate|map|table|exhibit|image|photo)\s*([0-9]+(?:\s*[.\-–]\s*[0-9]+)*[a-z]?|[ivxlc]+)\b\s*[.:)|\-–—]?\s*/i;

/** Builds figure records for one page: caption, labels inside the figure, and nearby text. */
export function describeFigures(
  candidates: FigureCandidate[],
  docId: string,
  page: number,
  lines: Line[],
  text: TextBox[],
): Omit<FigureMeta, 'width' | 'height'>[] {
  const pageLines = lines.filter((l) => l.page === page);
  return candidates.map(({ box, kind }) => {
    const inside = text
      .filter((t) => overlap(t, box) > area(t) * 0.5)
      .sort((p, q) => (Math.abs(p.y - q.y) > 3 ? p.y - q.y : p.x - q.x))
      .map((t) => t.str.trim())
      .filter(Boolean);
    const inner = inside.join(' ').replace(/\s+/g, ' ').slice(0, 600);

    const horiz = (l: Line) => l.x < box.x + box.w + 20 && l.x > box.x - box.w * 0.6 - 40;
    const bottom = box.y + box.h;
    let captionAt = -1;
    let best = Infinity;
    pageLines.forEach((l, i) => {
      if (!CAPTION_RE.test(l.text) || !horiz(l)) return;
      const top = l.y - l.size;
      const below = top - bottom; // caption under the figure
      const above = box.y - l.y; // caption over the figure (common for tables)
      const d = below >= -l.size && below < 80 ? below : above >= -2 && above < 60 ? above + 10 : Infinity;
      if (d < best) {
        best = d;
        captionAt = i;
      }
    });
    let label: string | undefined;
    let caption: string | undefined;
    const used = new Set<number>();
    if (captionAt >= 0) {
      const first = pageLines[captionAt];
      const parts = [first.text];
      used.add(captionAt);
      for (let i = captionAt + 1; i < pageLines.length && parts.length < 5; i++) {
        const prev = pageLines[i - 1];
        const l = pageLines[i];
        if (l.y - prev.y > prev.size * 1.8 || Math.abs(l.size - first.size) > 1.5 || CAPTION_RE.test(l.text)) break;
        if (l.y > box.y && l.y < bottom) break;
        parts.push(l.text);
        used.add(i);
      }
      const m = first.text.match(CAPTION_RE);
      if (m) {
        const word = /^tab/i.test(m[1]) ? 'Table' : /^fig/i.test(m[1]) ? 'Figure' : capitalizeWord(m[1]);
        label = `${word} ${m[2].replace(/\s+/g, '')}`;
      }
      caption = parts.join(' ').replace(/\s+/g, ' ').replace(CAPTION_RE, '').trim() || undefined;
    }

    // Context: the closest paragraph lines above and below that are not part of the figure or its caption.
    const outside = pageLines.filter((l, i) => !used.has(i) && !(l.y > box.y - 2 && l.y < bottom + 2 && l.x > box.x - 4 && l.x < box.x + box.w));
    const above = outside.filter((l) => l.y <= box.y).slice(-3);
    const below = outside.filter((l) => l.y >= bottom).slice(0, 3);
    const context = [...above, ...below].map((l) => l.text).join(' ').replace(/\s+/g, ' ').slice(0, 700);

    const id = 'f' + hashId(`${docId}|${page}|${Math.round(box.x)}|${Math.round(box.y)}|${Math.round(box.w)}`);
    return { id, docId, page, box, kind, label, caption, inner, context };
  });
}

function capitalizeWord(w: string) {
  const s = w.replace(/\.$/, '').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Drops lines printed inside figures (diagram labels), which are not sentences of the text. */
export function linesOutside(lines: Line[], figures: { page: number; box: Box }[]): Line[] {
  if (!figures.length) return lines;
  return lines.filter(
    (l) =>
      !figures.some(
        (f) => f.page === l.page && l.y > f.box.y + 1 && l.y - l.size * 0.8 < f.box.y + f.box.h && l.x >= f.box.x - 3 && l.x < f.box.x + f.box.w - 4,
      ),
  );
}

/** Renders a page and cuts out one box as a PNG. */
export async function cropFigure(page: pdfjs.PDFPageProxy, box: Box): Promise<{ blob: Blob; width: number; height: number } | null> {
  const PAD = 6;
  const base = page.getViewport({ scale: 1 });
  const x = Math.max(0, box.x - PAD);
  const y = Math.max(0, box.y - PAD);
  const w = Math.min(base.width, box.x + box.w + PAD) - x;
  const h = Math.min(base.height, box.y + box.h + PAD) - y;
  const scale = Math.min(3, Math.max(1.5, 1400 / Math.max(w, h)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  await page.render({
    canvas,
    viewport,
    transform: [1, 0, 0, 1, -x * scale, -y * scale],
    background: '#ffffff',
  }).promise;
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  canvas.width = canvas.height = 0;
  return blob ? { blob, width: Math.ceil(w * scale), height: Math.ceil(h * scale) } : null;
}
