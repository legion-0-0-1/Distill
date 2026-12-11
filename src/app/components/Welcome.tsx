import { FileText, FolderOpen, Trash } from 'lucide-react';
import { useRef, useState } from 'react';
import { useStore } from '../store';
import { useOpenProjectFile } from './Chrome';
import { Button, cx, Modal } from './ui';

export function DropArea({ onFiles, compact = false }: { onFiles: (files: File[], ocr: boolean) => void; compact?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [ocr, setOcr] = useState(false);
  const [over, setOver] = useState(false);
  const loadSample = useStore((s) => s.loadSample);
  const openFile = useOpenProjectFile();
  const fileRef = useRef<HTMLInputElement>(null);

  const take = (list: FileList | null) => {
    const files = [...(list ?? [])];
    const distill = files.find((f) => /\.distill$/i.test(f.name));
    if (distill) return openFile(distill);
    const pdfs = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdfs.length) onFiles(pdfs, ocr);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      className={cx(
        'relative rounded-2xl border-2 border-dashed bg-sheet text-center transition-colors',
        over ? 'border-ink bg-marker-soft/40' : 'border-rule-strong',
        compact ? 'px-8 py-10' : 'px-10 py-14',
      )}
    >
      <FileText className="mx-auto mb-4 h-9 w-9 text-graphite" strokeWidth={1.5} />
      <p className="text-xl font-bold text-ink">Drop your PDFs here</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-graphite">
        Textbooks, lecture notes, papers. Add as many as you like; concepts that appear in more than one are merged into one map.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" onClick={() => inputRef.current?.click()}>
          Choose PDFs
        </Button>
        {!compact && <Button onClick={() => loadSample()}>Try the sample chapter</Button>}
        {!compact && (
          <Button variant="ghost" onClick={() => fileRef.current?.click()}>
            <FolderOpen className="h-4 w-4" /> Open a .distill file
          </Button>
        )}
      </div>
      <label className="mt-5 inline-flex items-center gap-2 text-[13px] text-graphite">
        <input type="checkbox" checked={ocr} onChange={(e) => setOcr(e.target.checked)} className="accent-ink" />
        Read scanned pages too (slower; downloads about 10 MB of reading data the first time)
      </label>
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => take(e.target.files)} />
      <input ref={fileRef} type="file" accept=".distill" hidden onChange={(e) => take(e.target.files)} />
    </div>
  );
}

export function Welcome() {
  const { projects, openProject, deleteProject, addFiles } = useStore();
  const [confirm, setConfirm] = useState<{ id: string; name: string } | null>(null);
  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto grid max-w-5xl gap-10 px-8 py-14 lg:grid-cols-[1fr_300px]">
        <div>
          <h1 className="mb-2 text-3xl font-bold tracking-tight text-ink">Start a new map</h1>
          <p className="mb-8 max-w-prose text-graphite">
            Distill reads your PDFs on this computer, finds every definition and how the ideas connect, and cites the page for each one. Nothing is uploaded.
          </p>
          <DropArea onFiles={(files, ocr) => addFiles(files, ocr)} />
        </div>
        <aside>
          <h2 className="mb-3 text-sm font-semibold text-ink">Your projects</h2>
          {projects.length === 0 ? (
            <p className="text-sm text-graphite">Projects you make are saved in this browser and appear here.</p>
          ) : (
            <ul className="divide-y divide-rule rounded-lg border border-rule bg-sheet">
              {projects.map((p) => (
                <li key={p.id} className="group flex items-center gap-2 px-3 py-2.5">
                  <button onClick={() => openProject(p.id)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-semibold text-ink group-hover:underline">{p.name}</p>
                    <p className="text-xs text-pencil">
                      {p.conceptCount} concepts from {p.docCount} {p.docCount === 1 ? 'PDF' : 'PDFs'}, edited {new Date(p.updatedAt).toLocaleDateString()}
                    </p>
                  </button>
                  <button
                    onClick={() => setConfirm({ id: p.id, name: p.name })}
                    aria-label={`Delete ${p.name}`}
                    className="rounded p-1.5 text-pencil opacity-0 hover:text-danger group-hover:opacity-100 focus:opacity-100"
                  >
                    <Trash className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
      <Modal
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={`Delete “${confirm?.name}”?`}
        description="The map, your edits, study progress and the stored PDFs are removed from this browser. This can’t be undone. Export a .distill file first if you want a copy."
        width="max-w-md"
      >
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirm(null)}>Keep it</Button>
          <Button
            variant="primary"
            className="bg-danger hover:bg-danger/90"
            onClick={() => {
              deleteProject(confirm!.id);
              setConfirm(null);
            }}
          >
            Delete project
          </Button>
        </div>
      </Modal>
    </div>
  );
}
