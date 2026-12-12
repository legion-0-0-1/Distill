import { Download, FilePlus, Moon, Search, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { readDistillFile } from '../../export/distillFile';
import { useStore, type ViewName } from '../store';
import { ExportDialog } from './ExportDialog';
import { Button, cx, IconButton, Kbd, Modal, topicColor } from './ui';
import { Logo } from './Logo';

const VIEWS: { id: ViewName; label: string }[] = [
  { id: 'map', label: 'Mind map' },
  { id: 'network', label: 'Network' },
  { id: 'diagrams', label: 'Diagrams' },
  { id: 'glossary', label: 'Glossary' },
  { id: 'points', label: 'Key points' },
  { id: 'study', label: 'Study' },
  { id: 'sources', label: 'Sources' },
];

export function useOpenProjectFile() {
  const { importProject, notify, projects } = useStore();
  return async (file: File) => {
    try {
      const { project, pdfs } = await readDistillFile(file, new Set(projects.map((p) => p.id)));
      await importProject(project, pdfs);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That file could not be opened.', 'error');
    }
  };
}

export function Header() {
  const { project, view, setView, theme, setTheme, renameProject, setPaletteOpen, closeProject, query } = useStore();
  const [exportOpen, setExportOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project?.name ?? '');
  useEffect(() => setName(project?.name ?? ''), [project?.name]);

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-rule bg-sheet px-3">
      <button onClick={closeProject} className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-sheet-2" aria-label="All projects">
        <Logo className="h-6 w-6" />
        <span className="hidden text-[15px] font-bold tracking-tight text-ink sm:inline">Distill</span>
      </button>
      {project && (
        <>
          <span className="hidden text-rule-strong lg:inline" aria-hidden>
            /
          </span>
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                renameProject(name);
                setEditing(false);
              }}
            >
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  renameProject(name);
                  setEditing(false);
                }}
                onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
                aria-label="Project name"
                className="h-8 w-64 rounded-md border border-rule-strong bg-sheet px-2 text-sm font-semibold text-ink outline-none focus:border-focus"
              />
            </form>
          ) : (
            <button onClick={() => setEditing(true)} className="hidden max-w-[220px] truncate rounded-md px-2 py-1 text-sm font-semibold text-ink hover:bg-sheet-2 lg:block" title="Rename project">
              {project.name}
            </button>
          )}
          <nav className="flex h-full min-w-0 items-stretch overflow-x-auto [scrollbar-width:none] lg:ml-2 [&::-webkit-scrollbar]:hidden" aria-label="Views">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                onClick={() => setView(v.id)}
                aria-current={view === v.id ? 'page' : undefined}
                className={cx('relative whitespace-nowrap px-2.5 text-sm transition-colors xl:px-3', view === v.id ? 'font-semibold text-ink' : 'text-graphite hover:text-ink')}
              >
                <span key={String(view === v.id)} className={cx(view === v.id && 'marker marker-sweep')}>{v.label}</span>
              </button>
            ))}
          </nav>
        </>
      )}
      <span className="flex-1" />
      {project && (
        <button
          onClick={() => setPaletteOpen(true)}
          aria-label="Search everything"
          className={cx(
            'flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2 text-sm hover:border-rule-strong lg:w-52 lg:px-2.5',
            view === 'search' ? 'border-rule-strong bg-sheet text-ink' : 'border-rule bg-sheet-2 text-pencil',
          )}
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="hidden min-w-0 flex-1 truncate text-left lg:block">{view === 'search' && query ? query : 'Search everything'}</span>
          <span className="hidden lg:block">
            <Kbd>Ctrl K</Kbd>
          </span>
        </button>
      )}
      {project && (
        <Button variant="primary" size="sm" onClick={() => setExportOpen(true)} disabled={!project.concepts.length}>
          <Download className="h-4 w-4" /> <span className="hidden sm:inline">Export</span>
        </Button>
      )}
      <IconButton label={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </IconButton>
      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
    </header>
  );
}

export function Sidebar({ onAddFiles }: { onAddFiles: () => void }) {
  const { project, docFilter, setDocFilter, removeDoc, select, setView, restoreAllConcepts } = useStore();
  const [confirmDoc, setConfirmDoc] = useState<string | null>(null);
  if (!project) return null;
  const hiddenCount = project.edits.hiddenConcepts.length;
  const toggleDoc = (id: string) => {
    const all = project.docs.map((d) => d.id);
    const cur = docFilter.length ? docFilter : all;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setDocFilter(next.length === all.length || next.length === 0 ? [] : next);
  };
  const counts = new Map<string, number>();
  for (const c of project.concepts) for (const o of c.occurrences) counts.set(o.docId, (counts.get(o.docId) ?? 0) + 1);

  return (
    <aside className="scroll-thin hidden w-[248px] md:flex shrink-0 flex-col overflow-y-auto border-r border-rule bg-sheet" aria-label="Sources and topics">
      <section className="px-3 pb-2 pt-4">
        <div className="mb-2 flex items-center px-1">
          <h2 className="flex-1 text-xs font-semibold text-pencil">Sources</h2>
        </div>
        <ul className="space-y-0.5">
          {project.docs.map((d) => {
            const on = !docFilter.length || docFilter.includes(d.id);
            return (
              <li key={d.id} className="group flex items-start gap-2 rounded-md px-1 py-1.5 hover:bg-sheet-2">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggleDoc(d.id)}
                  aria-label={`Show concepts from ${d.name}`}
                  className="mt-0.5 accent-ink"
                  disabled={project.docs.length < 2}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-ink" title={d.name}>
                    {d.name.replace(/\.pdf$/i, '')}
                  </p>
                  <p className="text-xs text-pencil">
                    {d.pages} {d.pages === 1 ? 'page' : 'pages'}, {counts.get(d.id) ?? 0} concepts{d.ocr ? ', scanned' : ''}
                  </p>
                </div>
                <button
                  onClick={() => setConfirmDoc(d.id)}
                  aria-label={`Remove ${d.name}`}
                  className="rounded p-1 text-pencil opacity-0 hover:text-danger group-hover:opacity-100 focus:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
        <Button variant="ghost" size="sm" className="mt-1 w-full justify-start" onClick={onAddFiles}>
          <FilePlus className="h-4 w-4" /> Add PDFs
        </Button>
      </section>

      {project.topics.length > 0 && (
        <section className="border-t border-rule px-3 pb-4 pt-4">
          <h2 className="mb-2 px-1 text-xs font-semibold text-pencil">Topics</h2>
          <ul className="space-y-0.5">
            {project.topics.map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => {
                    setView('map');
                    select(t.conceptIds[0]);
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-sm text-ink-soft hover:bg-sheet-2 hover:text-ink"
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: topicColor(t.color) }} />
                  <span className="flex-1 truncate">{project.edits.renamedTopics[t.id] ?? t.name}</span>
                  <span className="text-xs tabular-nums text-pencil">{t.conceptIds.length}</span>
                </button>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <button onClick={restoreAllConcepts} className="mt-3 px-1.5 text-xs text-graphite underline decoration-rule-strong hover:text-ink">
              Show {hiddenCount} hidden {hiddenCount === 1 ? 'concept' : 'concepts'}
            </button>
          )}
        </section>
      )}

      <Modal
        open={!!confirmDoc}
        onOpenChange={(v) => !v && setConfirmDoc(null)}
        title="Remove this source?"
        description="Its concepts and links are removed and the map is rebuilt from the remaining PDFs. Your edits and study progress stay."
        width="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirmDoc(null)}>Keep it</Button>
          <Button
            variant="primary"
            onClick={() => {
              const id = confirmDoc!;
              setConfirmDoc(null);
              removeDoc(id);
            }}
          >
            Remove source
          </Button>
        </div>
      </Modal>
    </aside>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  const [visible, setVisible] = useState<typeof toast>(null);
  useEffect(() => {
    if (!toast) return;
    setVisible(toast);
    const t = setTimeout(() => setVisible(null), toast.tone === 'error' ? 7000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);
  if (!visible) return null;
  return (
    <div role="status" key={visible.id} className="fixed bottom-5 left-1/2 z-50 flex max-w-lg -translate-x-1/2 animate-[d-rise_240ms_cubic-bezier(.2,.8,.2,1)] items-start gap-3 rounded-lg bg-ink px-4 py-3 text-sm text-sheet shadow-pop">
      {visible.tone === 'error' && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#ff8a80]" />}
      <span className="flex-1">{visible.message}</span>
      <button onClick={() => setVisible(null)} aria-label="Dismiss" className="text-sheet/70 hover:text-sheet">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
