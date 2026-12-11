/**
 * OCR for scanned pages, using Tesseract (classic text recognition, not a language model).
 * Loaded only when a scanned PDF needs it. Language data downloads from the jsDelivr CDN once,
 * then the browser caches it.
 */
import type { Line } from '../types';
import type { PdfDocument } from './pdf';

type TesseractWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;
let workerPromise: Promise<TesseractWorker> | null = null;

async function getWorker() {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(({ createWorker }) => createWorker('eng'));
  }
  return workerPromise;
}

export async function ocrPages(
  pdf: PdfDocument,
  pages: number[],
  onProgress?: (done: number, total: number) => void,
): Promise<Line[]> {
  const worker = await getWorker();
  const out: Line[] = [];
  let done = 0;
  for (const p of pages) {
    const page = await pdf.getPage(p);
    const scale = 2;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
    for (const block of data.blocks ?? []) {
      for (const para of block.paragraphs) {
        for (const line of para.lines) {
          const text = line.text.replace(/\s+/g, ' ').trim();
          if (!text || line.confidence < 35) continue;
          const h = (line.rowAttributes?.rowHeight || line.bbox.y1 - line.bbox.y0) / scale;
          out.push({ text, page: p, x: line.bbox.x0 / scale, y: line.bbox.y0 / scale, size: Math.round(h * 0.8 * 2) / 2, bold: false });
        }
      }
    }
    canvas.width = canvas.height = 0;
    page.cleanup();
    onProgress?.(++done, pages.length);
  }
  return out;
}

export async function stopOcr() {
  if (workerPromise) {
    const w = await workerPromise;
    await w.terminate();
    workerPromise = null;
  }
}
