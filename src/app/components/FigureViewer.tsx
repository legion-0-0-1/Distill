import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Download, FileText, X } from 'lucide-react';
import { useEffect } from 'react';
import { download, slug } from '../../export/download';
import { getFigure } from '../../storage/db';
import { conceptLabel } from '../../engine/graph/view';
import type { Figure } from '../../engine/types';
import { useDocName, useFigures, useFigureUrl, useProjectView } from '../hooks';
import { useStore } from '../store';
import { Button, IconButton } from './ui';

export function figureTitle(f: Figure) {
  return f.label ?? (f.kind === 'drawing' ? 'Diagram' : 'Picture');
}

/** A figure at full size, with its caption, the concepts it shows, and the page it came from. */
export function FigureViewer() {
  const id = useStore((s) => s.figure);
  const openFigure = useStore((s) => s.openFigure);
  const openSource = useStore((s) => s.openSource);
  const select = useStore((s) => s.select);
  const projectId = useStore((s) => s.project?.id);
  const figures = useFigures();
  const view = useProjectView();
  const docName = useDocName();
  const index = figures.findIndex((f) => f.id === id);
  const f = index >= 0 ? figures[index] : null;
  const url = useFigureUrl(f?.id);
  const multi = useStore((s) => (s.project?.docs.length ?? 0) > 1);

  useEffect(() => {
    if (!f) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && index < figures.length - 1) openFigure(figures[index + 1].id);
      if (e.key === 'ArrowLeft' && index > 0) openFigure(figures[index - 1].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [f, index, figures, openFigure]);

  const concepts = (f?.conceptIds ?? []).map((cid) => view?.conceptById.get(cid)).filter((c): c is NonNullable<typeof c> => !!c);

  return (
    <Dialog.Root open={!!f} onOpenChange={(o) => !o && openFigure(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/55 backdrop-blur-[3px] data-[state=open]:animate-[d-fade_160ms_ease-out]" />
        <Dialog.Content className="fixed inset-3 z-50 flex flex-col overflow-hidden rounded-xl border border-rule bg-sheet shadow-pop outline-none data-[state=open]:animate-[d-rise_220ms_cubic-bezier(.2,.8,.2,1)] md:inset-8 md:flex-row">
          {f && (
            <>
              <div className="relative flex min-h-0 flex-1 items-center justify-center bg-sheet-2 p-4 md:p-8">
                {url ? (
                  <img
                    key={f.id}
                    src={url}
                    alt={f.caption ?? figureTitle(f)}
                    className="max-h-full max-w-full rounded-sm bg-white object-contain shadow-lift animate-[d-fade_200ms_ease-out]"
                  />
                ) : (
                  <div className="h-40 w-64 animate-pulse rounded bg-rule" />
                )}
                {figures.length > 1 && (
                  <p className="cite absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-sheet/90 px-2.5 py-0.5 text-xs text-graphite shadow-lift">
                    {index + 1} of {figures.length}
                  </p>
                )}
                <div className="pointer-events-none absolute inset-x-3 top-1/2 flex -translate-y-1/2 justify-between [&>*]:pointer-events-auto">
                  <IconButton label="Previous figure" disabled={index <= 0} onClick={() => openFigure(figures[index - 1].id)} className="bg-sheet/90 shadow-lift disabled:opacity-0">
                    <ChevronLeft className="h-5 w-5" />
                  </IconButton>
                  <IconButton label="Next figure" disabled={index >= figures.length - 1} onClick={() => openFigure(figures[index + 1].id)} className="bg-sheet/90 shadow-lift disabled:opacity-0">
                    <ChevronRight className="h-5 w-5" />
                  </IconButton>
                </div>
              </div>
              <div className="flex max-h-[42dvh] w-full shrink-0 flex-col border-t border-rule md:max-h-none md:w-[340px] md:border-l md:border-t-0">
                <div className="flex items-start gap-3 px-5 pt-5">
                  <div className="min-w-0 flex-1">
                    <Dialog.Title className="text-lg font-bold text-ink">{figureTitle(f)}</Dialog.Title>
                    <p className="mt-0.5 text-sm text-graphite">
                      {multi ? `${docName(f.docId)}, page` : 'Page'} {f.page}
                    </p>
                  </div>
                  <Dialog.Close asChild>
                    <button aria-label="Close" className="-mr-2 rounded-md p-1.5 text-graphite hover:bg-sheet-2 hover:text-ink">
                      <X className="h-4 w-4" />
                    </button>
                  </Dialog.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-auto px-5 pb-5 scroll-thin">
                  <Dialog.Description className="book mt-3 text-[15px] text-ink">
                    {f.caption ?? (f.inner ? `Labels in this figure: ${f.inner}` : 'This figure has no caption.')}
                  </Dialog.Description>
                  {concepts.length > 0 && (
                    <div className="mt-5">
                      <h3 className="text-sm font-semibold text-ink">Shows</h3>
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {concepts.map((c) => (
                          <li key={c.id}>
                            <button
                              onClick={() => {
                                select(c.id);
                                openFigure(null);
                              }}
                              className="rounded-full border border-rule bg-sheet px-2.5 py-1 text-sm text-ink transition-colors hover:border-ink hover:bg-marker-soft"
                            >
                              {conceptLabel(c)}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="mt-6 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        openFigure(null);
                        openSource({ docId: f.docId, page: f.page });
                      }}
                    >
                      <FileText className="h-4 w-4" /> Open page {f.page}
                    </Button>
                    <Button
                      size="sm"
                      onClick={async () => {
                        if (!projectId) return;
                        const blob = await getFigure(projectId, f.id);
                        if (blob) download(new Uint8Array(await blob.arrayBuffer()), `${slug(`${figureTitle(f)} p${f.page}`)}.png`, 'image/png');
                      }}
                    >
                      <Download className="h-4 w-4" /> Save image
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
