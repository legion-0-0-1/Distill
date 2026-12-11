import { Download, ImageDown, Search, ScanSearch } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DIAGRAM_KINDS, type Diagram, type DiagramKind } from '../../engine/graph/diagrams';
import { conceptLabel } from '../../engine/graph/view';
import type { Figure } from '../../engine/types';
import { diagramPng, diagramSvg } from '../../export/diagramImage';
import { download, slug } from '../../export/download';
import { docsWithoutFigures } from '../pipeline';
import { DiagramSvg } from '../components/DiagramSvg';
import { figureTitle } from '../components/FigureViewer';
import { Button, cx, IconButton } from '../components/ui';
import { useDiagrams, useDocName, useFigures, useFigureUrl, useProjectView } from '../hooks';
import { useStore } from '../store';

type Tab = 'pdf' | 'generated';
const KIND_ORDER: DiagramKind[] = ['types', 'parts', 'process', 'effects', 'compare'];

export function DiagramsView() {
  const figures = useFigures();
  const diagrams = useDiagrams();
  const view = useProjectView();
  const focus = useStore((s) => s.diagramFocus);
  const [tab, setTab] = useState<Tab>(() => (figures.length ? 'pdf' : 'generated'));
  const [kind, setKind] = useState<DiagramKind | 'all'>('all');
  const [q, setQ] = useState('');

  useEffect(() => {
    if (focus) {
      setTab('generated');
      setKind('all');
      setQ('');
    }
  }, [focus]);

  const match = (text: string) => !q.trim() || text.toLowerCase().includes(q.trim().toLowerCase());
  const labelsOf = (ids: string[]) =>
    ids
      .map((id) => view?.conceptById.get(id))
      .filter(Boolean)
      .map((c) => c!.label)
      .join(' ');

  const shownFigures = figures.filter((f) => match(`${f.label ?? ''} ${f.caption ?? ''} ${f.inner} ${labelsOf(f.conceptIds)}`));
  const shownDiagrams = diagrams.filter((d) => (kind === 'all' || d.kind === kind) && match(`${d.title} ${labelsOf(d.conceptIds)}`));
  const counts = useMemo(() => {
    const m = new Map<DiagramKind, number>();
    for (const d of diagrams) m.set(d.kind, (m.get(d.kind) ?? 0) + 1);
    return m;
  }, [diagrams]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-rule bg-sheet px-4 py-3 md:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Diagram source" className="relative flex rounded-lg bg-sheet-2 p-0.5 ring-1 ring-rule">
            {(
              [
                ['pdf', 'From your PDFs', figures.length],
                ['generated', 'Generated', diagrams.length],
              ] as const
            ).map(([id, label, n]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cx(
                  'relative z-10 flex h-8 items-center gap-2 rounded-md px-3 text-sm transition-colors duration-200',
                  tab === id ? 'font-semibold text-ink' : 'text-graphite hover:text-ink',
                )}
              >
                {label}
                <span className={cx('cite rounded px-1.5 text-xs transition-colors', tab === id ? 'bg-marker text-marker-ink' : 'bg-rule/70 text-graphite')}>{n}</span>
              </button>
            ))}
            <span
              aria-hidden
              className="absolute inset-y-0.5 left-0.5 rounded-md bg-sheet shadow-lift transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
              style={{ width: 'calc(50% - 2px)', transform: tab === 'pdf' ? 'translateX(0)' : 'translateX(100%)' }}
            />
          </div>
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pencil" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tab === 'pdf' ? 'Search captions and labels' : 'Search diagrams'}
              aria-label="Search diagrams"
              className="h-9 w-full rounded-md border border-rule bg-sheet-2 pl-8 pr-3 text-sm text-ink outline-none placeholder:text-pencil focus:border-focus focus:bg-sheet"
            />
          </div>
        </div>
        {tab === 'generated' && diagrams.length > 0 && (
          <div className="mx-auto mt-3 flex max-w-5xl flex-wrap gap-1.5">
            <Chip active={kind === 'all'} onClick={() => setKind('all')}>
              All
            </Chip>
            {KIND_ORDER.filter((k) => counts.get(k)).map((k) => (
              <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
                {DIAGRAM_KINDS[k].plural} <span className="cite text-graphite">{counts.get(k)}</span>
              </Chip>
            ))}
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto scroll-thin" key={tab}>
        <div className="mx-auto max-w-5xl animate-[d-rise_260ms_cubic-bezier(.2,.8,.2,1)] px-4 py-6 md:px-8">
          {tab === 'pdf' ? <FigureGrid figures={shownFigures} total={figures.length} /> : <DiagramList diagrams={shownDiagrams} total={diagrams.length} />}
        </div>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'flex h-7 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors',
        active ? 'border-ink bg-ink text-sheet [&_span]:text-sheet/70' : 'border-rule bg-sheet text-ink hover:border-rule-strong',
      )}
    >
      {children}
    </button>
  );
}

/* Figures taken from the PDFs. */

function FigureGrid({ figures, total }: { figures: Figure[]; total: number }) {
  const project = useStore((s) => s.project)!;
  const scan = useStore((s) => s.scanFigures);
  const setView = useStore((s) => s.setView);
  const [unscanned, setUnscanned] = useState(0);
  useEffect(() => {
    docsWithoutFigures(project).then(setUnscanned);
  }, [project]);
  const isSample = project.docs.every((d) => d.hash === 'sample');

  if (!total) {
    return (
      <Empty
        title={isSample ? 'The sample has no figures' : unscanned ? 'Look for figures in your PDFs' : 'No figures found'}
        action={
          isSample ? (
            <Button onClick={() => setView('sources')}>Add a PDF</Button>
          ) : unscanned ? (
            <Button variant="primary" onClick={scan}>
              <ScanSearch className="h-4 w-4" /> Find figures
            </Button>
          ) : undefined
        }
      >
        {isSample
          ? 'It is plain text, not a PDF. Add a PDF that has pictures or diagrams and they will appear here with their captions.'
          : unscanned
            ? `${unscanned === 1 ? 'This PDF was' : `${unscanned} PDFs were`} added before Distill could find figures. It reads each page again and takes about as long as the first time.`
            : 'Distill looks for pictures and drawn diagrams on each page. Scanned pages are skipped, because each one is a single picture.'}
      </Empty>
    );
  }
  if (!figures.length) return <Empty title="Nothing matches">Try a different word, or clear the search.</Empty>;
  return (
    <>
      <p className="mb-5 text-sm text-graphite">
        {total} {total === 1 ? 'figure' : 'figures'} taken from your PDFs, each linked to the concepts its caption and labels mention.
      </p>
      <ul className="columns-1 gap-5 sm:columns-2 lg:columns-3">
        {figures.map((f, i) => (
          <FigureCard key={f.id} f={f} i={i} />
        ))}
      </ul>
    </>
  );
}

function FigureCard({ f, i }: { f: Figure; i: number }) {
  const url = useFigureUrl(f.id);
  const openFigure = useStore((s) => s.openFigure);
  const select = useStore((s) => s.select);
  const view = useProjectView();
  const docName = useDocName();
  const multi = useStore((s) => (s.project?.docs.length ?? 0) > 1);
  const concepts = f.conceptIds.slice(0, 3).map((id) => view?.conceptById.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
  return (
    <li className="mb-5 break-inside-avoid animate-[d-fade_360ms_ease-out_both]" style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
      <figure className="group overflow-hidden rounded-lg border border-rule bg-sheet transition-shadow hover:shadow-lift">
        <button onClick={() => openFigure(f.id)} className="block w-full bg-white p-3" aria-label={`Open ${figureTitle(f)}, page ${f.page}`}>
          {url ? (
            <img
              src={url}
              alt={f.caption ?? figureTitle(f)}
              loading="lazy"
              className="mx-auto max-h-72 w-auto object-contain transition-transform duration-300 ease-out group-hover:scale-[1.015]"
              style={{ aspectRatio: `${f.width} / ${f.height}` }}
            />
          ) : (
            <div className="w-full animate-pulse rounded bg-sheet-2" style={{ aspectRatio: `${f.width} / ${f.height}`, maxHeight: '18rem' }} />
          )}
        </button>
        <figcaption className="border-t border-rule px-4 py-3">
          <p className="text-sm">
            <span className="font-bold text-ink">{figureTitle(f)}</span>{' '}
            <span className="text-graphite">
              {multi ? `${docName(f.docId)}, ` : ''}p. {f.page}
            </span>
          </p>
          {f.caption && <p className="book mt-1 line-clamp-3 text-[14px] text-ink-soft">{f.caption}</p>}
          {concepts.length > 0 && (
            <ul className="mt-2.5 flex flex-wrap gap-1">
              {concepts.map((c) => (
                <li key={c.id}>
                  <button onClick={() => select(c.id)} className="rounded-full bg-sheet-2 px-2 py-0.5 text-xs text-ink ring-1 ring-rule transition-colors hover:bg-marker-soft hover:ring-marker">
                    {conceptLabel(c)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </figcaption>
      </figure>
    </li>
  );
}

/* Diagrams generated from the concept graph. */

function DiagramList({ diagrams, total }: { diagrams: Diagram[]; total: number }) {
  if (!total) {
    return (
      <Empty title="No diagrams yet">
        Diagrams are drawn from the links Distill finds, such as “is a type of”, “is part of” and “leads to”. Add more of your material, or add links by hand from the concept panel.
      </Empty>
    );
  }
  if (!diagrams.length) return <Empty title="Nothing matches">Try a different word, or show all kinds.</Empty>;
  return (
    <ul className="space-y-6">
      {diagrams.map((d) => (
        <DiagramCard key={d.id} d={d} />
      ))}
    </ul>
  );
}

function DiagramCard({ d }: { d: Diagram }) {
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const focus = useStore((s) => s.diagramFocus);
  const clearFocus = useStore((s) => s.clearDiagramFocus);
  const notify = useStore((s) => s.notify);
  const ref = useRef<HTMLLIElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState(false);
  const involved = !!selected && d.conceptIds.includes(selected);

  useEffect(() => {
    if (focus !== d.id || !ref.current) return;
    ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setFlash(true);
    clearFocus();
    const t = setTimeout(() => setFlash(false), 1600);
    return () => clearTimeout(t);
  }, [focus, d.id, clearFocus]);

  const save = async (format: 'svg' | 'png') => {
    if (!drawing.current) return;
    try {
      if (format === 'svg') download(await diagramSvg(drawing.current), `${slug(d.title)}.svg`, 'image/svg+xml');
      else download(new Uint8Array(await (await diagramPng(drawing.current)).arrayBuffer()), `${slug(d.title)}.png`, 'image/png');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'The diagram could not be saved.', 'error');
    }
  };

  return (
    <li
      ref={ref}
      className={cx(
        'scroll-mt-4 rounded-xl border bg-sheet transition-[border-color,box-shadow] duration-500',
        flash ? 'border-marker shadow-[0_0_0_4px_var(--marker-soft)]' : involved ? 'border-rule-strong' : 'border-rule',
      )}
    >
      <div className="flex items-start gap-3 px-5 pb-2 pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-ink">{d.title}</h2>
          <p className="mt-0.5 text-sm text-graphite">{d.summary}</p>
        </div>
        <IconButton label="Save as SVG" onClick={() => save('svg')}>
          <Download className="h-4 w-4" />
        </IconButton>
        <IconButton label="Save as PNG" onClick={() => save('png')}>
          <ImageDown className="h-4 w-4" />
        </IconButton>
      </div>
      <div className="overflow-x-auto px-3 pb-4 scroll-thin" ref={drawing}>
        <DiagramSvg diagram={d} selected={selected} onConcept={select} />
      </div>
    </li>
  );
}

function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-graphite">{children}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
