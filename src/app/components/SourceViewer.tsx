import * as pdfjs from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { openPdf, type PdfDocument } from '../../engine/extract/pdf';
import { getFile } from '../../storage/db';
import { useDocName } from '../hooks';
import { useStore } from '../store';
import { Button, Modal } from './ui';

const docCache = new Map<string, Promise<PdfDocument | null>>();

function loadDoc(projectId: string, docId: string) {
  const key = `${projectId}:${docId}`;
  if (!docCache.has(key)) {
    docCache.set(
      key,
      getFile(projectId, docId).then(async (row) => (row ? openPdf(await row.data.arrayBuffer()) : null)),
    );
  }
  return docCache.get(key)!;
}

function alnumMap(s: string) {
  let out = '';
  const idx: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i].toLowerCase();
    if (/[\p{L}\p{N}]/u.test(ch)) {
      out += ch;
      idx.push(i);
    }
  }
  return { out, idx };
}

export function SourceViewer() {
  const source = useStore((s) => s.source);
  const openSource = useStore((s) => s.openSource);
  const projectId = useStore((s) => s.project?.id);
  const doc = useStore((s) => s.project?.docs.find((d) => d.id === s.source?.docId));
  const docName = useDocName();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [boxes, setBoxes] = useState<{ left: number; top: number; width: number; height: number }[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    if (source) setPage(source.page);
  }, [source]);

  useEffect(() => {
    if (!source || !projectId) return;
    let cancelled = false;
    setState('loading');
    setBoxes([]);
    (async () => {
      const pdf = await loadDoc(projectId, source.docId).catch(() => null);
      if (cancelled) return;
      if (!pdf) return setState('missing');
      const p = await pdf.getPage(Math.min(Math.max(1, page), pdf.numPages));
      const base = p.getViewport({ scale: 1 });
      const scale = Math.min(1.6, 760 / base.width);
      const viewport = p.getViewport({ scale });
      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      setSize({ w: viewport.width, h: viewport.height });
      await p.render({ canvas, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }).promise;
      if (cancelled) return;
      setState('ready');

      // Highlight the cited sentence.
      if (source.sentence && page === source.page) {
        const content = await p.getTextContent();
        const items = content.items.filter((i): i is TextItem => 'str' in i);
        let joined = '';
        const owner: number[] = [];
        items.forEach((it, k) => {
          for (let c = 0; c < it.str.length; c++) owner.push(k);
          joined += it.str;
          owner.push(k);
          joined += ' ';
        });
        const pg = alnumMap(joined);
        const target = alnumMap(source.sentence).out;
        const probe = target.slice(0, 40);
        let at = probe ? pg.out.indexOf(probe) : -1;
        if (at < 0 && target.length > 60) at = pg.out.indexOf(target.slice(20, 60)) - 20;
        if (at >= 0) {
          const endA = Math.min(pg.out.length - 1, at + target.length - 1);
          const first = owner[pg.idx[Math.max(0, at)]];
          const last = owner[pg.idx[endA]];
          const rects: typeof boxes = [];
          for (let k = first; k <= last; k++) {
            const it = items[k];
            if (!it.str.trim()) continue;
            const tx = pdfjs.Util.transform(viewport.transform, it.transform as number[]);
            const h = Math.hypot(tx[2], tx[3]);
            rects.push({ left: tx[4], top: tx[5] - h, width: it.width * scale, height: h * 1.2 });
          }
          if (!cancelled) setBoxes(rects);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, page, projectId]);

  if (!source) return null;
  return (
    <Modal
      open={!!source}
      onOpenChange={(v) => !v && openSource(null)}
      title={docName(source.docId)}
      description={`Page ${page}${doc ? ` of ${doc.pages}` : ''}`}
      width="max-w-[860px]"
    >
      {source.sentence && (
        <blockquote className="book mb-4 border-l-4 border-marker pl-4 text-[15px] text-ink">{source.sentence}</blockquote>
      )}
      {state === 'missing' ? (
        <p className="rounded-lg border border-rule bg-sheet-2 px-4 py-8 text-center text-sm text-graphite">
          The original PDF isn’t stored for this project, so only the quoted sentence can be shown.
        </p>
      ) : (
        <>
          <div className="relative mx-auto overflow-hidden rounded border border-rule bg-white" style={{ width: size.w || undefined, minHeight: 200 }}>
            <canvas ref={canvasRef} className="block" />
            {boxes.map((b, i) => (
              <span
                key={i}
                className="pointer-events-none absolute rounded-[2px] mix-blend-multiply"
                style={{ left: b.left, top: b.top, width: b.width, height: b.height, background: 'rgb(255 225 77 / 0.55)' }}
              />
            ))}
            {state === 'loading' && <div className="absolute inset-0 grid place-items-center text-sm text-graphite">Opening the page…</div>}
          </div>
          {doc && (
            <div className="mt-4 flex items-center justify-center gap-3">
              <Button size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
                <ChevronLeft className="h-4 w-4" /> Previous page
              </Button>
              <span className="cite text-sm text-graphite">
                {page} / {doc.pages}
              </span>
              <Button size="sm" onClick={() => setPage((p) => Math.min(doc.pages, p + 1))} disabled={page >= doc.pages}>
                Next page <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
