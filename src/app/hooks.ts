import { useEffect, useMemo, useState } from 'react';
import { buildCorpus, extractFacts, type Fact, type TextSentence } from '../engine/corpus';
import { buildDiagrams } from '../engine/graph/diagrams';
import type { Figure } from '../engine/types';
import { getExtracted, getFigure } from '../storage/db';
import { buildMindTree, buildView, type ProjectView } from '../engine/graph/view';
import { useStore } from './store';

export function useProjectView(): ProjectView | null {
  const project = useStore((s) => s.project);
  const docFilter = useStore((s) => s.docFilter);
  return useMemo(() => (project ? buildView(project, docFilter.length ? new Set(docFilter) : null) : null), [project, docFilter]);
}

export function useMindTree() {
  const view = useProjectView();
  const name = useStore((s) => s.project?.name ?? '');
  return useMemo(() => (view ? buildMindTree(view, name) : null), [view, name]);
}

export function useDocName() {
  const docs = useStore((s) => s.project?.docs);
  return useMemo(() => {
    const m = new Map((docs ?? []).map((d) => [d.id, d.name.replace(/\.pdf$/i, '')]));
    return (id: string) => m.get(id) ?? 'Unknown source';
  }, [docs]);
}

/** Figures from the PDFs in reading order, respecting the document filter. */
export function useFigures(): Figure[] {
  const project = useStore((s) => s.project);
  const docFilter = useStore((s) => s.docFilter);
  return useMemo(() => {
    if (!project?.figures) return [];
    const order = new Map(project.docs.map((d, i) => [d.id, i]));
    return project.figures
      .filter((f) => order.has(f.docId) && (!docFilter.length || docFilter.includes(f.docId)))
      .sort((a, b) => order.get(a.docId)! - order.get(b.docId)! || a.page - b.page || a.box.y - b.box.y);
  }, [project, docFilter]);
}

export function useDiagrams() {
  const view = useProjectView();
  return useMemo(() => (view ? buildDiagrams(view) : []), [view]);
}

let corpusCache: { key: string; corpus: Promise<TextSentence[]> } | null = null;

/** Every sentence of the project in reading order, respecting the document filter. Null while loading. */
export function useCorpus(): TextSentence[] | null {
  const projectId = useStore((s) => s.project?.id);
  const docs = useStore((s) => s.project?.docs);
  const docFilter = useStore((s) => s.docFilter);
  const key = `${projectId}:${(docs ?? []).map((d) => d.id).join()}`;
  const [loaded, setLoaded] = useState<{ key: string; corpus: TextSentence[] } | null>(null);
  useEffect(() => {
    if (!projectId || !docs) return;
    let live = true;
    if (corpusCache?.key !== key) {
      const order = new Map(docs.map((d, i) => [d.id, i]));
      corpusCache = {
        key,
        corpus: getExtracted(projectId).then((all) => buildCorpus(all.filter((d) => order.has(d.docId)).sort((a, b) => order.get(a.docId)! - order.get(b.docId)!))),
      };
    }
    corpusCache.corpus.then((corpus) => live && setLoaded({ key, corpus })).catch(() => live && setLoaded({ key, corpus: [] }));
    return () => {
      live = false;
    };
  }, [key, projectId, docs]);
  return useMemo(() => {
    if (loaded?.key !== key) return null;
    return docFilter.length ? loaded.corpus.filter((s) => docFilter.includes(s.docId)) : loaded.corpus;
  }, [loaded, key, docFilter]);
}

/** Formulas, numbers, dates and lists found in the text. Null while loading. */
export function useFacts(): Fact[] | null {
  const corpus = useCorpus();
  return useMemo(() => corpus && extractFacts(corpus), [corpus]);
}

const figureUrls = new Map<string, string>();

/** An object URL for a stored figure image. */
export function useFigureUrl(figureId: string | null | undefined): string | null {
  const projectId = useStore((s) => s.project?.id);
  const key = projectId && figureId ? `${projectId}:${figureId}` : null;
  const [url, setUrl] = useState<string | null>(key ? (figureUrls.get(key) ?? null) : null);
  useEffect(() => {
    if (!key || !projectId || !figureId) return setUrl(null);
    const hit = figureUrls.get(key);
    if (hit) return setUrl(hit);
    setUrl(null);
    let live = true;
    getFigure(projectId, figureId).then((blob) => {
      if (!blob) return;
      const u = URL.createObjectURL(blob);
      figureUrls.set(key, u);
      if (live) setUrl(u);
    });
    return () => {
      live = false;
    };
  }, [key, projectId, figureId]);
  return url;
}
