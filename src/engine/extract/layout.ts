/**
 * Turns positioned lines into clean blocks: headings (with levels) and paragraphs.
 * Removes running headers/footers and page numbers, and rejoins hyphenated words.
 */
import type { Block, ExtractedDoc, Line } from '../types';

const PAGE_NUM_RE = /^(page\s*)?(\d{1,4}|[ivxlcdm]{1,7})(\s*(of|\/)\s*\d+)?$/i;
const BULLET_RE = /^([•●○◦▪▫■□‣⁃∙·\-–—*]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/;
const CAPTION_RE = /^(fig(ure)?|table|chart|plate|exhibit|source|photo)\.?\s*\d/i;
const NUMBERED_RE = /^((chapter|section|unit|part|lesson|module|topic)\s+([\dIVXLC]+)\b|(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(?=\p{Lu}))/iu;

function norm(text: string): string {
  return text.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
}

/** Lines repeated at the top or bottom edge of many pages are running heads/feet. */
function stripRunningLines(lines: Line[], pageCount: number): Line[] {
  const byPage = new Map<number, Line[]>();
  for (const l of lines) {
    const arr = byPage.get(l.page) ?? [];
    arr.push(l);
    byPage.set(l.page, arr);
  }
  const edgeCounts = new Map<string, number>();
  const edgeSet = new Set<Line>();
  for (const pageLines of byPage.values()) {
    const sorted = [...pageLines].sort((a, b) => a.y - b.y);
    const edges = [...sorted.slice(0, 2), ...sorted.slice(-2)];
    const seen = new Set<string>();
    for (const l of edges) {
      edgeSet.add(l);
      const k = norm(l.text);
      if (!seen.has(k)) {
        seen.add(k);
        edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
      }
    }
  }
  const threshold = Math.max(3, Math.ceil(pageCount * 0.2));
  return lines.filter((l) => {
    if (!edgeSet.has(l)) return true;
    const t = l.text.trim();
    if (PAGE_NUM_RE.test(t)) return false;
    if ((edgeCounts.get(norm(t)) ?? 0) >= threshold && t.length < 120) return false;
    return true;
  });
}

function bodySize(lines: Line[]): number {
  const weight = new Map<number, number>();
  for (const l of lines) weight.set(l.size, (weight.get(l.size) ?? 0) + l.text.length);
  let best = 10;
  let bestW = -1;
  for (const [s, w] of weight) if (w > bestW) [best, bestW] = [s, w];
  return best;
}

function looksLikeHeading(l: Line, body: number, sizeRatio: number): 'size' | 'bold' | 'number' | null {
  const t = l.text.trim();
  if (t.length < 2 || t.length > 140) return null;
  if (!/\p{L}{2}/u.test(t)) return null;
  if (CAPTION_RE.test(t)) return null;
  const words = t.split(/\s+/).length;
  if (words > 16) return null;
  const endsLikeSentence = /[.;,]$/.test(t) && !/\b(etc|vs|cont)\.$/i.test(t);
  if (l.size >= body * sizeRatio && !endsLikeSentence) return 'size';
  const numbered = NUMBERED_RE.test(t);
  if (numbered && l.size >= body * 0.98 && (l.bold || t.length <= 80) && !endsLikeSentence && words <= 12) return 'number';
  if (l.bold && t.length <= 90 && words <= 12 && !endsLikeSentence && /^[\p{Lu}\d]/u.test(t)) return 'bold';
  return null;
}

function numberingDepth(t: string): number | null {
  const m = t.match(NUMBERED_RE);
  if (!m) return null;
  if (m[2]) return /chapter|part|unit/i.test(m[2]) ? 1 : 2;
  if (m[4]) return Math.min(4, m[4].split('.').length);
  return null;
}

export function linesToBlocks(doc: ExtractedDoc): Block[] {
  const lines = stripRunningLines(doc.lines, doc.pageCount);
  if (!lines.length) return [];
  const body = bodySize(lines);

  // Decide which lines are headings. Raise the bar if the document is heading-heavy.
  let ratio = 1.12;
  let kinds = lines.map((l) => looksLikeHeading(l, body, ratio));
  if (kinds.filter(Boolean).length > lines.length * 0.25) {
    ratio = 1.3;
    kinds = lines.map((l) => {
      const k = looksLikeHeading(l, body, ratio);
      return k === 'bold' ? null : k;
    });
  }

  // Size tiers for size-based headings: bigger font = higher level.
  const tierSizes = [...new Set(lines.filter((_, i) => kinds[i] === 'size').map((l) => Math.round(l.size)))].sort(
    (a, b) => b - a,
  );
  const levelForSize = (s: number) => Math.min(3, tierSizes.indexOf(Math.round(s)) + 1 || 3);
  const boldLevel = Math.min(4, tierSizes.length + 1);

  const blocks: Block[] = [];
  const section: { level: number; title: string }[] = [];
  const path = () => section.map((s) => s.title);

  let para: Line[] = [];
  const flushPara = () => {
    if (!para.length) return;
    let text = '';
    for (const l of para) {
      const t = l.text.trim();
      if (!text) text = t;
      else if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(t)) text = text.slice(0, -1) + t;
      else text += ' ' + t;
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (text.length > 1) {
      blocks.push({ kind: 'para', level: 0, text, page: para[0].page, docId: doc.docId, section: path(), boldLead: para[0].boldLead });
    }
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const kind = kinds[i];
    if (kind) {
      flushPara();
      // Merge a heading that wraps onto a second line of the same style.
      let text = l.text.trim();
      while (
        i + 1 < lines.length &&
        kinds[i + 1] === kind &&
        lines[i + 1].page === l.page &&
        Math.abs(lines[i + 1].size - l.size) < 0.6 &&
        lines[i + 1].y - lines[i].y < l.size * 2 &&
        text.length + lines[i + 1].text.length < 140 &&
        !NUMBERED_RE.test(lines[i + 1].text.trim())
      ) {
        i++;
        text += ' ' + lines[i].text.trim();
      }
      const level =
        numberingDepth(text) ?? (kind === 'size' ? levelForSize(l.size) : kind === 'bold' ? boldLevel : 2);
      while (section.length && section[section.length - 1].level >= level) section.pop();
      const clean = text.replace(/\s+/g, ' ');
      blocks.push({ kind: 'heading', level, text: clean, page: l.page, docId: doc.docId, section: path() });
      section.push({ level, title: clean });
      continue;
    }

    const prev = para[para.length - 1];
    if (prev) {
      const t = l.text.trim();
      const prevT = prev.text.trim();
      const gap = l.page === prev.page ? l.y - prev.y : Infinity;
      const lineGap = Math.max(prev.size, l.size) * 1.75;
      const endsSentence = /[.!?:"”)]$/.test(prevT);
      const newBlock =
        (l.page === prev.page && gap > lineGap) ||
        (l.page !== prev.page && endsSentence) ||
        BULLET_RE.test(t) ||
        (l.boldLead && endsSentence) ||
        (endsSentence && l.x > prev.x + l.size * 1.2 && l.page === prev.page) ||
        Math.abs(l.size - prev.size) > body * 0.15 ||
        CAPTION_RE.test(t);
      if (newBlock) flushPara();
    }
    para.push(l);
  }
  flushPara();
  return blocks;
}
