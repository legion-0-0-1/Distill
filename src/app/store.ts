import { create } from 'zustand';
import { hashId } from '../engine/nlp/text';
import { SCHEMA_VERSION, emptyEdits, type Card, type Project, type Relation, type RelationType } from '../engine/types';
import * as store from '../storage/db';
import { addFilesToProject, reanalyze, runAnalysis, scanFigures, type FileProgress } from './pipeline';
import { SAMPLE_NAME, sampleDoc } from './sample';

export type ViewName = 'map' | 'network' | 'diagrams' | 'glossary' | 'points' | 'study' | 'sources' | 'search';

export interface SourceRef {
  docId: string;
  page: number;
  sentence?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  docCount: number;
  conceptCount: number;
}

interface Processing {
  files: FileProgress[];
  analyze: { stage: string; fraction: number } | null;
}

interface State {
  ready: boolean;
  projects: ProjectSummary[];
  project: Project | null;
  view: ViewName;
  selected: string | null;
  docFilter: string[];
  processing: Processing | null;
  source: SourceRef | null;
  toast: { id: number; message: string; tone?: 'error' | 'info' } | null;
  theme: 'light' | 'dark';
  showDefinitions: boolean;
  crossLinks: 'selected' | 'all' | 'none';
  hiddenRelationTypes: RelationType[];
  paletteOpen: boolean;
  /** The figure shown full size, if any. */
  figure: string | null;
  /** A generated diagram to scroll to when the diagrams view opens. */
  diagramFocus: string | null;
  /** What the search page is showing. */
  query: string;

  init: () => Promise<void>;
  newProject: (name?: string) => Promise<Project>;
  openProject: (id: string) => Promise<void>;
  closeProject: () => void;
  deleteProject: (id: string) => Promise<void>;
  renameProject: (name: string) => void;
  addFiles: (files: File[], ocr: boolean) => Promise<void>;
  removeDoc: (docId: string) => Promise<void>;
  loadSample: () => Promise<void>;
  importProject: (project: Project, files?: { docId: string; name: string; data: Blob }[]) => Promise<void>;

  setView: (v: ViewName) => void;
  /** Opens the search page with everything about a term or phrase. */
  openSearch: (query: string) => void;
  setQuery: (query: string) => void;
  select: (conceptId: string | null) => void;
  setDocFilter: (ids: string[]) => void;
  openSource: (s: SourceRef | null) => void;
  notify: (message: string, tone?: 'error' | 'info') => void;
  setTheme: (t: 'light' | 'dark') => void;
  setShowDefinitions: (v: boolean) => void;
  setCrossLinks: (v: State['crossLinks']) => void;
  toggleRelationType: (t: RelationType) => void;
  setPaletteOpen: (v: boolean) => void;
  openFigure: (id: string | null) => void;
  showDiagram: (id: string) => void;
  clearDiagramFocus: () => void;
  scanFigures: () => Promise<void>;

  hideConcept: (id: string) => void;
  restoreAllConcepts: () => void;
  renameConcept: (id: string, label: string) => void;
  toggleStar: (id: string) => void;
  renameTopic: (id: string, name: string) => void;
  hideRelation: (id: string) => void;
  addRelation: (from: string, to: string, type: RelationType) => void;
  updateCard: (card: Card) => void;
  /** Brings the flashcards of these concepts forward to now. Returns how many. */
  dueNow: (conceptIds: string[]) => number;
  setSync: (sync: Project['sync']) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave(project: Project) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await store.saveProject(project);
    useStore.setState({ projects: await store.listProjects() });
  }, 500);
}

function blankProject(name: string): Project {
  const now = new Date().toISOString();
  return {
    version: SCHEMA_VERSION,
    id: 'p' + hashId(now + Math.random()),
    name,
    createdAt: now,
    updatedAt: now,
    docs: [],
    concepts: [],
    relations: [],
    topics: [],
    keySentences: [],
    chunks: [],
    cards: [],
    edits: emptyEdits(),
    stats: { sentences: 0, words: 0 },
  };
}

const LAST_KEY = 'distill:last-project';
const PREFS_KEY = 'distill:prefs';

export const useStore = create<State>((set, get) => {
  const editProject = (fn: (p: Project) => Project) => {
    const p = get().project;
    if (!p) return;
    const next = { ...fn(p), updatedAt: new Date().toISOString() };
    set({ project: next });
    scheduleSave(next);
  };
  const edit = (fn: (e: Project['edits']) => Project['edits']) => editProject((p) => ({ ...p, edits: fn(p.edits) }));
  const savePrefs = () => {
    const { theme, showDefinitions, crossLinks, hiddenRelationTypes } = get();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, showDefinitions, crossLinks, hiddenRelationTypes }));
  };

  return {
    ready: false,
    projects: [],
    project: null,
    view: 'map',
    selected: null,
    docFilter: [],
    processing: null,
    source: null,
    toast: null,
    theme: 'light',
    showDefinitions: true,
    crossLinks: 'selected',
    hiddenRelationTypes: ['related'],
    paletteOpen: false,
    figure: null,
    diagramFocus: null,
    query: '',

    async init() {
      try {
        const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
        const theme = prefs.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        set({
          theme,
          showDefinitions: prefs.showDefinitions ?? true,
          crossLinks: prefs.crossLinks ?? 'selected',
          hiddenRelationTypes: prefs.hiddenRelationTypes ?? ['related'],
        });
        document.documentElement.dataset.theme = theme;
      } catch {
        /* default prefs */
      }
      const projects = await store.listProjects();
      set({ projects });
      const params = new URLSearchParams(location.search);
      if (params.get('sample') === '1') {
        history.replaceState(null, '', location.pathname);
        await get().loadSample();
      } else {
        const last = localStorage.getItem(LAST_KEY);
        if (last && projects.some((p) => p.id === last)) await get().openProject(last);
      }
      set({ ready: true });
    },

    async newProject(name = 'Untitled project') {
      const p = blankProject(name);
      await store.saveProject(p);
      localStorage.setItem(LAST_KEY, p.id);
      set({ project: p, projects: await store.listProjects(), selected: null, docFilter: [], view: 'map' });
      return p;
    },

    async openProject(id) {
      const p = await store.loadProject(id);
      if (!p) return;
      localStorage.setItem(LAST_KEY, id);
      set({ project: p, selected: null, docFilter: [], source: null, query: '', view: get().view === 'search' ? 'map' : get().view });
    },

    closeProject() {
      localStorage.removeItem(LAST_KEY);
      set({ project: null, selected: null, docFilter: [] });
    },

    async deleteProject(id) {
      await store.deleteProject(id);
      if (get().project?.id === id) get().closeProject();
      set({ projects: await store.listProjects() });
    },

    renameProject(name) {
      editProject((p) => ({ ...p, name: name.trim() || p.name }));
    },

    async addFiles(files, ocr) {
      let project = get().project ?? (await get().newProject(files[0]?.name.replace(/\.pdf$/i, '') ?? 'Untitled project'));
      if (!project.docs.length && project.name === 'Untitled project' && files[0]) {
        project = { ...project, name: files[0].name.replace(/\.pdf$/i, '') };
      }
      const progress: FileProgress[] = files.map((f) => ({ name: f.name, stage: 'waiting', fraction: 0 }));
      set({ processing: { files: progress, analyze: null } });
      try {
        const { project: next, scannedSkipped } = await addFilesToProject(project, files, { ocr }, {
          onFile: (i, p) => {
            const cur = get().processing;
            if (!cur) return;
            const files2 = [...cur.files];
            files2[i] = p;
            set({ processing: { ...cur, files: files2 } });
          },
          onAnalyze: (stage, fraction) => {
            const cur = get().processing;
            if (cur) set({ processing: { ...cur, analyze: { stage, fraction } } });
          },
        });
        await store.saveProject(next);
        set({ project: next, projects: await store.listProjects() });
        const failed = get().processing?.files.filter((f) => f.stage === 'error') ?? [];
        if (scannedSkipped.length)
          get().notify(`${scannedSkipped.join(', ')} looks scanned. Add it again with “Read scanned pages” turned on.`, 'info');
        else if (failed.length) get().notify(`${failed.map((f) => f.name).join(', ')}: ${failed[0].message}`, 'error');
      } catch (err) {
        get().notify(err instanceof Error ? err.message : 'Analysis failed.', 'error');
      } finally {
        set({ processing: null });
      }
    },

    async removeDoc(docId) {
      const p = get().project;
      if (!p) return;
      await store.removeDoc(p.id, docId);
      const remaining = p.docs.filter((d) => d.id !== docId);
      const extracted = await store.getExtracted(p.id);
      set({ processing: { files: [], analyze: { stage: 'Updating the map', fraction: 0 } } });
      try {
        const docs = remaining
          .map((meta) => ({ meta, extracted: extracted.find((e) => e.docId === meta.id)! }))
          .filter((d) => d.extracted);
        const next = await reanalyze(p, docs, (stage, fraction) => set({ processing: { files: [], analyze: { stage, fraction } } }));
        await store.saveProject(next);
        set({ project: next, projects: await store.listProjects(), docFilter: get().docFilter.filter((id) => id !== docId) });
      } finally {
        set({ processing: null });
      }
    },

    async loadSample() {
      const existing = get().projects.find((p) => p.name === SAMPLE_NAME);
      if (existing) return get().openProject(existing.id);
      const base = blankProject(SAMPLE_NAME);
      set({ processing: { files: [{ name: 'Cell biology sample', stage: 'done', fraction: 1 }], analyze: { stage: 'Reading', fraction: 0 } } });
      try {
        const doc = sampleDoc();
        const meta = { id: doc.docId, name: doc.name, pages: doc.pageCount, addedAt: base.createdAt, hash: 'sample', scanned: false };
        const project = await runAnalysis(
          { projectId: base.id, name: base.name, createdAt: base.createdAt, docs: [{ extracted: doc, meta }] },
          (stage, fraction) => set({ processing: { files: [], analyze: { stage, fraction } } }),
        );
        await store.saveExtracted(project.id, doc);
        await store.saveProject(project);
        localStorage.setItem(LAST_KEY, project.id);
        set({ project, projects: await store.listProjects(), selected: null, view: 'map' });
      } finally {
        set({ processing: null });
      }
    },

    async importProject(project, files = []) {
      await store.saveProject(project);
      for (const f of files) await store.saveFile(project.id, f.docId, f.name, f.data);
      localStorage.setItem(LAST_KEY, project.id);
      set({ project, projects: await store.listProjects(), selected: null, view: 'map', docFilter: [] });
      get().notify(`Opened “${project.name}”.`);
    },

    setView: (view) => set({ view }),
    openSearch: (query) => set({ view: 'search', query, selected: null, paletteOpen: false }),
    setQuery: (query) => set({ query }),
    openFigure: (figure) => set({ figure }),
    showDiagram: (diagramFocus) => set({ view: 'diagrams', diagramFocus }),
    clearDiagramFocus: () => set({ diagramFocus: null }),
    async scanFigures() {
      const p = get().project;
      if (!p) return;
      set({ processing: { files: [], analyze: { stage: 'Finding figures', fraction: 0 } } });
      try {
        const next = await scanFigures(p, (stage, fraction) => set({ processing: { files: [], analyze: { stage, fraction } } }));
        await store.saveProject(next);
        set({ project: next, projects: await store.listProjects() });
        const n = next.figures?.length ?? 0;
        get().notify(n ? `Found ${n} ${n === 1 ? 'figure' : 'figures'}.` : 'No figures found in these PDFs.');
      } catch (err) {
        get().notify(err instanceof Error ? err.message : 'The PDFs could not be scanned.', 'error');
      } finally {
        set({ processing: null });
      }
    },
    select: (selected) => set({ selected }),
    setDocFilter: (docFilter) => set({ docFilter }),
    openSource: (source) => set({ source }),
    notify: (message, tone = 'info') => set({ toast: { id: Date.now(), message, tone } }),
    setTheme(theme) {
      document.documentElement.dataset.theme = theme;
      set({ theme });
      savePrefs();
    },
    setShowDefinitions(showDefinitions) {
      set({ showDefinitions });
      savePrefs();
    },
    setCrossLinks(crossLinks) {
      set({ crossLinks });
      savePrefs();
    },
    toggleRelationType(t) {
      const cur = get().hiddenRelationTypes;
      set({ hiddenRelationTypes: cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t] });
      savePrefs();
    },
    setPaletteOpen: (paletteOpen) => set({ paletteOpen }),

    hideConcept(id) {
      edit((e) => ({ ...e, hiddenConcepts: [...new Set([...e.hiddenConcepts, id])] }));
      if (get().selected === id) set({ selected: null });
    },
    restoreAllConcepts() {
      edit((e) => ({ ...e, hiddenConcepts: [] }));
    },
    renameConcept(id, label) {
      const clean = label.trim();
      if (!clean) return;
      edit((e) => ({ ...e, renamedConcepts: { ...e.renamedConcepts, [id]: clean } }));
    },
    toggleStar(id) {
      edit((e) => ({ ...e, starred: e.starred.includes(id) ? e.starred.filter((x) => x !== id) : [...e.starred, id] }));
    },
    renameTopic(id, name) {
      const clean = name.trim();
      if (!clean) return;
      edit((e) => ({ ...e, renamedTopics: { ...e.renamedTopics, [id]: clean } }));
    },
    hideRelation(id) {
      edit((e) => ({
        ...e,
        hiddenRelations: [...new Set([...e.hiddenRelations, id])],
        addedRelations: e.addedRelations.filter((r) => r.id !== id),
      }));
    },
    addRelation(from, to, type) {
      const rel: Relation = { id: 'u' + hashId(`${from}|${to}|${type}|${Date.now()}`), from, to, type, evidence: [], weight: 3, userAdded: true };
      edit((e) => ({ ...e, addedRelations: [...e.addedRelations, rel] }));
    },
    updateCard(card) {
      editProject((p) => ({ ...p, cards: p.cards.map((c) => (c.id === card.id ? card : c)) }));
    },
    dueNow(conceptIds) {
      const ids = new Set(conceptIds);
      const now = new Date().toISOString();
      const hits = get().project?.cards.filter((c) => c.conceptId && ids.has(c.conceptId)).length ?? 0;
      editProject((p) => {
        // Unseen cards have no due date to bring forward, so they move to the front of the queue instead.
        const mine = p.cards.filter((c) => c.conceptId && ids.has(c.conceptId)).map((c) => ({ ...c, due: now }));
        return { ...p, cards: [...mine, ...p.cards.filter((c) => !c.conceptId || !ids.has(c.conceptId))] };
      });
      return hits;
    },
    setSync(sync) {
      editProject((p) => ({ ...p, sync }));
    },
  };
});
