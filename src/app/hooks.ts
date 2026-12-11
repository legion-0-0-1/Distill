import { useMemo } from 'react';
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
