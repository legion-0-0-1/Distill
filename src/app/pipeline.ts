/** Turns dropped files into an analyzed project: extract → (OCR) → analyze in a worker → save. */
import type { AnalyzeInput } from '../engine/analyze';
import { linesOutside } from '../engine/extract/figures';
import { extractDoc, extractFiguresOnly, openPdf, sha256Hex } from '../engine/extract/pdf';
import type { DocMeta, ExtractedDoc, Project } from '../engine/types';
import type { WorkerRequest, WorkerResponse } from '../engine/worker';
import { getExtracted, getFile, saveExtracted, saveFigure, saveFile } from '../storage/db';

export interface FileProgress {
  name: string;
  stage: 'waiting' | 'reading' | 'ocr' | 'done' | 'error' | 'skipped';
  fraction: number;
  message?: string;
}

export interface PipelineCallbacks {
  onFile: (index: number, p: FileProgress) => void;
  onAnalyze: (stage: string, fraction: number) => void;
}

export function runAnalysis(input: AnalyzeInput, onProgress: (stage: string, fraction: number) => void): Promise<Project> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (msg.type === 'progress') onProgress(msg.stage, msg.fraction);
      else {
        worker.terminate();
        if (msg.type === 'done') resolve(msg.project);
        else reject(new Error(msg.message));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || 'The analysis stopped unexpectedly.'));
    };
    worker.postMessage({ type: 'analyze', input } satisfies WorkerRequest);
  });
}

export interface AddOptions {
  /** Run OCR on scanned pages. */
  ocr: boolean;
}

export async function addFilesToProject(
  project: Project,
  files: File[],
  opts: AddOptions,
  cb: PipelineCallbacks,
): Promise<{ project: Project; scannedSkipped: string[] }> {
  const known = new Set(project.docs.map((d) => d.hash));
  const newDocs: { extracted: ExtractedDoc; meta: DocMeta }[] = [];
  const scannedSkipped: string[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    cb.onFile(i, { name: file.name, stage: 'reading', fraction: 0 });
    try {
      const buf = await file.arrayBuffer();
      const hash = await sha256Hex(buf);
      if (known.has(hash)) {
        cb.onFile(i, { name: file.name, stage: 'skipped', fraction: 1, message: 'Already in this project' });
        continue;
      }
      known.add(hash);
      const docId = 'd' + hash.slice(0, 12);
      const pdf = await openPdf(buf);
      const extracted = await extractDoc(
        pdf,
        docId,
        file.name,
        ({ page, pages }) => cb.onFile(i, { name: file.name, stage: 'reading', fraction: page / pages }),
        (img) => saveFigure(project.id, docId, img.id, img.blob),
      );
      const scanned = extracted.emptyPages.length > extracted.pageCount * 0.5;
      let ocrDone = false;
      if (extracted.emptyPages.length && opts.ocr) {
        cb.onFile(i, { name: file.name, stage: 'ocr', fraction: 0, message: 'Reading scanned pages' });
        const { ocrPages } = await import('../engine/extract/ocr');
        const lines = await ocrPages(pdf, extracted.emptyPages, (d, t) => cb.onFile(i, { name: file.name, stage: 'ocr', fraction: d / t }));
        extracted.lines.push(...lines);
        extracted.lines.sort((a, b) => a.page - b.page);
        ocrDone = true;
      } else if (scanned) {
        scannedSkipped.push(file.name);
      }
      await pdf.loadingTask.destroy();
      const meta: DocMeta = { id: docId, name: file.name, pages: extracted.pageCount, addedAt: new Date().toISOString(), hash, scanned, ocr: ocrDone };
      await saveFile(project.id, docId, file.name, new Blob([buf], { type: 'application/pdf' }));
      await saveExtracted(project.id, extracted);
      newDocs.push({ extracted, meta });
      cb.onFile(i, { name: file.name, stage: 'done', fraction: 1 });
    } catch (err) {
      cb.onFile(i, {
        name: file.name,
        stage: 'error',
        fraction: 1,
        message: /password/i.test(String(err)) ? 'This PDF is password-protected.' : 'This file could not be read as a PDF.',
      });
    }
  }

  if (!newDocs.length) return { project, scannedSkipped };
  const existing = await getExtracted(project.id);
  const existingIds = new Set(project.docs.map((d) => d.id));
  const docs = [
    ...project.docs
      .map((meta) => ({ meta, extracted: existing.find((e) => e.docId === meta.id) }))
      .filter((d): d is { meta: DocMeta; extracted: ExtractedDoc } => !!d.extracted && existingIds.has(d.meta.id)),
    ...newDocs,
  ];
  const next = await reanalyze(project, docs, cb.onAnalyze);
  return { project: next, scannedSkipped };
}

/** Number of documents in a project that were read before figure support and can still be scanned. */
export async function docsWithoutFigures(project: Project): Promise<number> {
  const existing = await getExtracted(project.id);
  return existing.filter((e) => !e.figures && project.docs.some((d) => d.id === e.docId)).length;
}

/** Finds figures in the stored PDFs of an older project, then reanalyzes it. */
export async function scanFigures(project: Project, onProgress: (stage: string, fraction: number) => void): Promise<Project> {
  const existing = await getExtracted(project.id);
  const todo = existing.filter((e) => !e.figures && project.docs.some((d) => d.id === e.docId));
  for (let k = 0; k < todo.length; k++) {
    const ex = todo[k];
    const file = await getFile(project.id, ex.docId);
    if (!file) {
      ex.figures = [];
      await saveExtracted(project.id, ex);
      continue;
    }
    const pdf = await openPdf(await file.data.arrayBuffer());
    try {
      ex.figures = await extractFiguresOnly(
        pdf,
        ex.docId,
        ex.lines,
        (img) => saveFigure(project.id, ex.docId, img.id, img.blob),
        ({ page, pages }) => onProgress(`Finding figures in ${ex.name}`, (k + page / pages) / todo.length),
      );
      ex.lines = linesOutside(ex.lines, ex.figures);
    } finally {
      await pdf.loadingTask.destroy();
    }
    await saveExtracted(project.id, ex);
  }
  const all = await getExtracted(project.id);
  const docs = project.docs
    .map((meta) => ({ meta, extracted: all.find((e) => e.docId === meta.id) }))
    .filter((d): d is { meta: DocMeta; extracted: ExtractedDoc } => !!d.extracted);
  return reanalyze(project, docs, onProgress);
}

export async function reanalyze(
  project: Project,
  docs: { extracted: ExtractedDoc; meta: DocMeta }[],
  onProgress: (stage: string, fraction: number) => void,
): Promise<Project> {
  if (!docs.length) {
    return { ...project, docs: [], concepts: [], relations: [], topics: [], keySentences: [], chunks: [], cards: [], stats: { sentences: 0, words: 0 } };
  }
  return runAnalysis({ projectId: project.id, name: project.name, createdAt: project.createdAt, docs, previous: project }, onProgress);
}
