/** Local storage in the browser (IndexedDB). Nothing here ever leaves the device. */
import Dexie, { type Table } from 'dexie';
import type { ExtractedDoc, Project } from '../engine/types';

export interface ProjectRow {
  id: string;
  name: string;
  updatedAt: string;
  docCount: number;
  conceptCount: number;
  project: Project;
}

export interface FileRow {
  id: string; // `${projectId}:${docId}`
  projectId: string;
  docId: string;
  name: string;
  data: Blob;
}

export interface ExtractedRow {
  id: string; // `${projectId}:${docId}`
  projectId: string;
  extracted: ExtractedDoc;
}

class DistillDB extends Dexie {
  projects!: Table<ProjectRow, string>;
  files!: Table<FileRow, string>;
  extracted!: Table<ExtractedRow, string>;

  constructor() {
    super('distill');
    this.version(1).stores({
      projects: 'id, updatedAt',
      files: 'id, projectId',
      extracted: 'id, projectId',
    });
  }
}

export const db = new DistillDB();

export async function saveProject(project: Project) {
  await db.projects.put({
    id: project.id,
    name: project.name,
    updatedAt: project.updatedAt,
    docCount: project.docs.length,
    conceptCount: project.concepts.length,
    project,
  });
}

export async function listProjects() {
  const rows = await db.projects.orderBy('updatedAt').reverse().toArray();
  return rows.map(({ id, name, updatedAt, docCount, conceptCount }) => ({ id, name, updatedAt, docCount, conceptCount }));
}

export async function loadProject(id: string) {
  return (await db.projects.get(id))?.project ?? null;
}

export async function deleteProject(id: string) {
  await db.transaction('rw', db.projects, db.files, db.extracted, async () => {
    await db.projects.delete(id);
    await db.files.where('projectId').equals(id).delete();
    await db.extracted.where('projectId').equals(id).delete();
  });
}

export async function saveFile(projectId: string, docId: string, name: string, data: Blob) {
  await db.files.put({ id: `${projectId}:${docId}`, projectId, docId, name, data });
}

export async function getFile(projectId: string, docId: string) {
  return db.files.get(`${projectId}:${docId}`);
}

export async function removeDoc(projectId: string, docId: string) {
  await db.files.delete(`${projectId}:${docId}`);
  await db.extracted.delete(`${projectId}:${docId}`);
}

export async function saveExtracted(projectId: string, extracted: ExtractedDoc) {
  await db.extracted.put({ id: `${projectId}:${extracted.docId}`, projectId, extracted });
}

export async function getExtracted(projectId: string) {
  return (await db.extracted.where('projectId').equals(projectId).toArray()).map((r) => r.extracted);
}
