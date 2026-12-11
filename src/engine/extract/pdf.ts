/**
 * Reads a PDF with pdf.js and rebuilds positioned lines of text.
 * Runs on the main thread: pdf.js already parses in its own worker.
 */
import * as pdfjs from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedDoc, Line } from '../types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDocument = pdfjs.PDFDocumentProxy;

interface Item {
  str: string;
  x: number;
  y: number; // from top
  w: number;
  size: number;
  bold: boolean;
}

export async function openPdf(data: ArrayBuffer): Promise<PdfDocument> {
  // pdf.js takes ownership of the buffer it is given, so hand it a copy.
  return pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const BOLD_RE = /bold|black|heavy|semibold|demi|-bd\b|,b\b/i;

function fontIsBold(page: pdfjs.PDFPageProxy, fontName: string, family: string | undefined): boolean {
  if (family && BOLD_RE.test(family)) return true;
  try {
    if (page.commonObjs.has(fontName)) {
      const font = page.commonObjs.get(fontName) as { name?: string; bold?: boolean; black?: boolean } | null;
      if (font?.bold || font?.black) return true;
      if (font?.name && BOLD_RE.test(font.name)) return true;
    }
  } catch {
    /* font not loaded: treat as regular */
  }
  return false;
}

async function pageItems(page: pdfjs.PDFPageProxy): Promise<{ items: Item[]; width: number; height: number }> {
  const viewport = page.getViewport({ scale: 1 });
  // Loading the operator list makes the real font names (and so boldness) available.
  try {
    await page.getOperatorList();
  } catch {
    /* boldness is a nice-to-have */
  }
  const content = await page.getTextContent();
  const items: Item[] = [];
  for (const raw of content.items) {
    if (!('str' in raw)) continue;
    const it = raw as TextItem;
    if (!it.str || !it.str.trim()) continue;
    const [a, b, c, d, e, f] = it.transform as number[];
    const size = Math.hypot(c, d) || Math.hypot(a, b) || it.height || 10;
    // Skip rotated text (margin labels, watermarks).
    if (Math.abs(b) > 0.01 * Math.abs(a) + 0.01 && Math.abs(a) < Math.abs(b)) continue;
    items.push({
      str: it.str,
      x: e,
      y: viewport.height - f,
      w: it.width,
      size,
      bold: fontIsBold(page, it.fontName, content.styles[it.fontName]?.fontFamily),
    });
  }
  return { items, width: viewport.width, height: viewport.height };
}

/** Orders fragments for reading, handling simple two-column layouts. */
function readingOrder(items: Item[], width: number): Item[] {
  const mid = width / 2;
  const crossing = items.filter((i) => i.x < mid - 4 && i.x + i.w > mid + 4);
  const left = items.filter((i) => i.x + i.w <= mid + 4);
  const right = items.filter((i) => i.x >= mid - 4 && !(i.x < mid - 4 && i.x + i.w > mid + 4));
  const twoCol =
    items.length > 40 &&
    crossing.length < items.length * 0.08 &&
    left.length > items.length * 0.25 &&
    right.length > items.length * 0.25;

  const byPos = (p: Item, q: Item) => (Math.abs(p.y - q.y) > Math.min(p.size, q.size) * 0.4 ? p.y - q.y : p.x - q.x);
  if (!twoCol) return [...items].sort(byPos);

  const colTop = Math.min(...left.map((i) => i.y), ...right.map((i) => i.y));
  const colBottom = Math.max(...left.map((i) => i.y), ...right.map((i) => i.y));
  const before = crossing.filter((i) => i.y < colTop + 2).sort(byPos);
  const after = crossing.filter((i) => i.y >= colTop + 2).sort(byPos);
  const between = after.filter((i) => i.y <= colBottom);
  const tail = after.filter((i) => i.y > colBottom);
  // Spanning items in the middle of the columns (figure captions, wide equations) go after the left column.
  return [...before, ...left.sort(byPos), ...between, ...right.sort(byPos), ...tail];
}

function buildLines(items: Item[], page: number, width: number): Line[] {
  const ordered = readingOrder(items, width);
  const lines: Line[] = [];
  let cur: Item[] = [];

  const flush = () => {
    if (!cur.length) return;
    let text = '';
    let lastEnd = -Infinity;
    for (const it of cur) {
      const gap = it.x - lastEnd;
      if (text && gap > it.size * 0.12 && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
      text += it.str;
      lastEnd = it.x + it.w;
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (!text) {
      cur = [];
      return;
    }
    let chars = 0;
    let boldChars = 0;
    const sizes = new Map<number, number>();
    for (const it of cur) {
      const n = it.str.length;
      chars += n;
      if (it.bold) boldChars += n;
      const s = Math.round(it.size * 2) / 2;
      sizes.set(s, (sizes.get(s) ?? 0) + n);
    }
    const size = [...sizes.entries()].sort((p, q) => q[1] - p[1])[0][0];
    let boldLead: string | undefined;
    if (cur[0].bold && boldChars < chars) {
      const lead: string[] = [];
      for (const it of cur) {
        if (!it.bold) break;
        lead.push(it.str);
      }
      const t = lead.join(' ').replace(/\s+/g, ' ').trim();
      if (t.length > 1) boldLead = t;
    }
    lines.push({
      text,
      page,
      x: Math.min(...cur.map((i) => i.x)),
      y: cur[0].y,
      size,
      bold: boldChars / chars > 0.6,
      boldLead,
    });
    cur = [];
  };

  for (const it of ordered) {
    if (!cur.length) {
      cur.push(it);
      continue;
    }
    const ref = cur[0];
    const tol = Math.max(2, Math.max(ref.size, it.size) * 0.45);
    const prev = cur[cur.length - 1];
    const sameLine = Math.abs(it.y - ref.y) < tol && it.x >= prev.x - 1;
    if (sameLine) cur.push(it);
    else {
      flush();
      cur.push(it);
    }
  }
  flush();
  return lines;
}

export interface ExtractProgress {
  page: number;
  pages: number;
}

export async function extractDoc(
  pdf: PdfDocument,
  docId: string,
  name: string,
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractedDoc> {
  const lines: Line[] = [];
  const emptyPages: number[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const { items, width } = await pageItems(page);
    const chars = items.reduce((n, i) => n + i.str.trim().length, 0);
    if (chars < 25) emptyPages.push(p);
    lines.push(...buildLines(items, p, width));
    page.cleanup();
    onProgress?.({ page: p, pages: pdf.numPages });
    // Yield so the progress bar can paint.
    if (p % 4 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  const outline: ExtractedDoc['outline'] = [];
  try {
    const raw = await pdf.getOutline();
    const walk = (nodes: typeof raw, level: number) => {
      for (const n of nodes ?? []) {
        if (n.title?.trim()) outline.push({ title: n.title.trim(), level });
        if (n.items?.length && level < 4) walk(n.items, level + 1);
      }
    };
    walk(raw, 1);
  } catch {
    /* outline is optional */
  }

  return { docId, name, pageCount: pdf.numPages, lines, emptyPages, outline };
}
