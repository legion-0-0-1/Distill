import { BookOpen } from 'lucide-react';
import { useMemo } from 'react';
import { useStore } from '../store';
import { Button } from '../components/ui';
import { DropArea } from '../components/Welcome';

export function SourcesView() {
  const project = useStore((s) => s.project);
  const openSource = useStore((s) => s.openSource);
  const addFiles = useStore((s) => s.addFiles);
  const stats = useMemo(() => {
    const m = new Map<string, { concepts: number; defs: number; points: number; figures: number }>();
    for (const d of project?.docs ?? []) m.set(d.id, { concepts: 0, defs: 0, points: 0, figures: 0 });
    for (const f of project?.figures ?? []) if (m.get(f.docId)) m.get(f.docId)!.figures++;
    for (const c of project?.concepts ?? []) {
      for (const o of c.occurrences) m.get(o.docId) && m.get(o.docId)!.concepts++;
      for (const d of c.definitions) m.get(d.docId) && m.get(d.docId)!.defs++;
    }
    for (const k of project?.keySentences ?? []) m.get(k.docId) && m.get(k.docId)!.points++;
    return m;
  }, [project]);
  if (!project) return null;

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-8 pb-24 pt-8">
        <h1 className="text-2xl font-bold text-ink">Sources</h1>
        <p className="mb-6 mt-1 text-sm text-graphite">
          {project.stats.words.toLocaleString()} words in {project.stats.sentences.toLocaleString()} sentences, read on this computer.
        </p>
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-rule-strong text-xs text-graphite">
              <th className="py-2 pr-4 font-medium">Document</th>
              <th className="py-2 pr-4 text-right font-medium">Pages</th>
              <th className="py-2 pr-4 text-right font-medium">Concepts</th>
              <th className="py-2 pr-4 text-right font-medium">Definitions</th>
              <th className="py-2 pr-4 text-right font-medium">Key points</th>
              <th className="py-2 pr-4 text-right font-medium">Figures</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {project.docs.map((d) => {
              const s = stats.get(d.id)!;
              return (
                <tr key={d.id} className="border-b border-rule">
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-ink">{d.name.replace(/\.pdf$/i, '')}</p>
                    <p className="text-xs text-pencil">
                      Added {new Date(d.addedAt).toLocaleDateString()}
                      {d.ocr ? ', scanned pages read with OCR' : d.scanned ? ', looks scanned; add it again with scanned-page reading on' : ''}
                    </p>
                  </td>
                  <td className="cite py-3 pr-4 text-right text-ink-soft">{d.pages}</td>
                  <td className="cite py-3 pr-4 text-right text-ink-soft">{s?.concepts ?? 0}</td>
                  <td className="cite py-3 pr-4 text-right text-ink-soft">{s?.defs ?? 0}</td>
                  <td className="cite py-3 pr-4 text-right text-ink-soft">{s?.points ?? 0}</td>
                  <td className="cite py-3 pr-4 text-right text-ink-soft">{s?.figures ?? 0}</td>
                  <td className="py-3 text-right">
                    <Button size="sm" onClick={() => openSource({ docId: d.id, page: 1 })}>
                      <BookOpen className="h-4 w-4" /> Open
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-10">
          <h2 className="mb-3 text-sm font-semibold text-ink">Add more material</h2>
          <DropArea compact onFiles={(files, ocr) => addFiles(files, ocr)} />
        </div>
      </div>
    </div>
  );
}
