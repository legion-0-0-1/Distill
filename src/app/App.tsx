import { useEffect, useRef, useState } from 'react';
import { Header, Sidebar, Toast } from './components/Chrome';
import { FigureViewer } from './components/FigureViewer';
import { Inspector } from './components/Inspector';
import { Palette } from './components/Palette';
import { Processing } from './components/Processing';
import { SourceViewer } from './components/SourceViewer';
import { TooltipProvider } from './components/ui';
import { DropArea, Welcome } from './components/Welcome';
import { useStore } from './store';
import { DiagramsView } from './views/DiagramsView';
import { GlossaryView } from './views/GlossaryView';
import { MapView } from './views/MapView';
import { NetworkView } from './views/NetworkView';
import { PointsView } from './views/PointsView';
import { SearchView } from './views/SearchView';
import { SourcesView } from './views/SourcesView';
import { StudyView } from './views/StudyView';

export default function App() {
  const { ready, init, project, view, addFiles, select } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role=dialog]')) select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  // Drop PDFs anywhere on an open project to add them.
  useEffect(() => {
    if (!project?.docs.length) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const pdfs = [...(e.dataTransfer?.files ?? [])].filter((f) => /\.pdf$/i.test(f.name));
      if (pdfs.length) addFiles(pdfs, false);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [project?.docs.length, addFiles]);

  if (!ready) {
    return <div className="grid h-dvh place-items-center text-sm text-graphite">Opening Distill…</div>;
  }

  const hasData = !!project && project.docs.length > 0;

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col">
        <Header />
        {!project ? (
          <main className="min-h-0 flex-1">
            <Welcome />
          </main>
        ) : !hasData ? (
          <main className="grid min-h-0 flex-1 place-items-center px-6">
            <div className="w-full max-w-2xl">
              <DropArea onFiles={(files, ocr) => addFiles(files, ocr)} />
            </div>
          </main>
        ) : (
          <div className="flex min-h-0 flex-1">
            <Sidebar onAddFiles={() => fileRef.current?.click()} />
            <main className="min-w-0 flex-1 animate-[d-fade_200ms_ease-out]" id="main" key={view}>
              {view === 'map' && <MapView />}
              {view === 'network' && <NetworkView />}
              {view === 'diagrams' && <DiagramsView />}
              {view === 'glossary' && <GlossaryView />}
              {view === 'points' && <PointsView />}
              {view === 'study' && <StudyView />}
              {view === 'sources' && <SourcesView />}
              {view === 'search' && <SearchView />}
            </main>
            {view !== 'study' && view !== 'sources' && <Inspector />}
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) addFiles(files, false);
          }}
        />
        {dragging && (
          <div className="pointer-events-none fixed inset-3 z-30 grid place-items-center rounded-2xl border-2 border-dashed border-ink bg-paper/80 backdrop-blur-sm">
            <p className="text-xl font-bold text-ink">Drop to add to “{project?.name}”</p>
          </div>
        )}
        <Processing />
        <SourceViewer />
        <FigureViewer />
        <Palette />
        <Toast />
      </div>
    </TooltipProvider>
  );
}
