/**
 * The .distill project file: a zip holding the whole knowledge base, the edits,
 * study progress, the reading data needed to re-analyze, and (optionally) the PDFs.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { hashId } from '../engine/nlp/text';
import { SCHEMA_VERSION, type ExtractedDoc, type Project } from '../engine/types';
import { db, getExtracted, getFigures, saveExtracted, saveFigure } from '../storage/db';

interface Manifest {
  format: 'distill';
  version: number;
  savedAt: string;
  includesPdfs: boolean;
}

export async function writeDistillFile(project: Project, includePdfs: boolean): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const manifest: Manifest = { format: 'distill', version: SCHEMA_VERSION, savedAt: new Date().toISOString(), includesPdfs: includePdfs };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  files['project.json'] = strToU8(JSON.stringify(project));
  for (const e of await getExtracted(project.id)) files[`extracted/${e.docId}.json`] = strToU8(JSON.stringify(e));
  // Figure images are small and are what makes the diagrams view work without the PDFs.
  for (const f of await getFigures(project.id)) files[`figures/${f.docId}/${f.id.split(':')[1]}.png`] = new Uint8Array(await f.data.arrayBuffer());
  if (includePdfs) {
    const rows = await db.files.where('projectId').equals(project.id).toArray();
    for (const r of rows) files[`pdfs/${r.docId}.pdf`] = new Uint8Array(await r.data.arrayBuffer());
  }
  // PDFs are already compressed; level 1 keeps saving fast.
  return zipSync(files, { level: includePdfs ? 1 : 6 });
}

export async function readDistillFile(file: File, existingIds: Set<string>) {
  const zip = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!zip['manifest.json'] || !zip['project.json']) throw new Error('This is not a Distill project file.');
  const manifest = JSON.parse(strFromU8(zip['manifest.json'])) as Manifest;
  if (manifest.format !== 'distill') throw new Error('This is not a Distill project file.');
  if (manifest.version > SCHEMA_VERSION) throw new Error('This file was made by a newer version of Distill. Reload the page to update.');
  const project = JSON.parse(strFromU8(zip['project.json'])) as Project;
  if (existingIds.has(project.id)) {
    project.id = 'p' + hashId(project.id + Date.now());
    project.name = `${project.name} (copy)`;
  }
  const extracted: ExtractedDoc[] = [];
  const pdfs: { docId: string; name: string; data: Blob }[] = [];
  for (const [path, data] of Object.entries(zip)) {
    if (path.startsWith('extracted/')) extracted.push(JSON.parse(strFromU8(data)));
    if (path.startsWith('figures/') && path.endsWith('.png')) {
      const [, docId, file] = path.split('/');
      if (docId && file) await saveFigure(project.id, docId, file.slice(0, -4), new Blob([data.slice()], { type: 'image/png' }));
    }
    if (path.startsWith('pdfs/')) {
      const docId = path.slice(5, -4);
      const name = project.docs.find((d) => d.id === docId)?.name ?? `${docId}.pdf`;
      pdfs.push({ docId, name, data: new Blob([data.slice()], { type: 'application/pdf' }) });
    }
  }
  for (const e of extracted) await saveExtracted(project.id, e);
  return { project, pdfs };
}
