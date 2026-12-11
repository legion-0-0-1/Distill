import { useMemo, useState } from 'react';
import { useDocName } from '../hooks';
import { useStore } from '../store';
import { Cite } from '../components/Cite';
import { TermText } from '../components/TermText';
import { cx } from '../components/ui';

export function PointsView() {
  const project = useStore((s) => s.project);
  const docFilter = useStore((s) => s.docFilter);
  const docName = useDocName();
  const [density, setDensity] = useState<'top' | 'all'>('top');

  const grouped = useMemo(() => {
    if (!project) return [];
    const keep = (docId: string) => !docFilter.length || docFilter.includes(docId);
    const byDoc = new Map<string, Map<string, typeof project.keySentences>>();
    // Within each section, show the best sentences in reading order.
    const sentences = project.keySentences.filter((k) => keep(k.docId) && (density === 'all' || k.score >= 0.55));
    for (const k of sentences) {
      const sec = k.section.length ? k.section.join(' › ') : 'Opening pages';
      const docMap = byDoc.get(k.docId) ?? new Map();
      docMap.set(sec, [...(docMap.get(sec) ?? []), k]);
      byDoc.set(k.docId, docMap);
    }
    return [...byDoc.entries()].map(([docId, secs]) => ({
      docId,
      sections: [...secs.entries()].map(([name, items]) => ({ name, items: items.sort((a, b) => a.page - b.page) })),
    }));
  }, [project, docFilter, density]);

  if (!project) return null;
  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-8 pb-24 pt-8">
        <div className="mb-8 flex flex-wrap items-end gap-4">
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-ink">Key points</h1>
            <p className="mt-1 max-w-prose text-sm text-graphite">
              The sentences that connect most strongly to the rest of each section, quoted exactly and in reading order. Underlined terms open in the map.
            </p>
          </div>
          <div className="flex rounded-lg border border-rule bg-sheet p-1 text-[13px]" role="group" aria-label="How many points">
            {(['top', 'all'] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDensity(d)}
                aria-pressed={density === d}
                className={cx('h-7 rounded-md px-3', density === d ? 'bg-ink text-sheet' : 'text-graphite hover:text-ink')}
              >
                {d === 'top' ? 'Most important' : 'All picked'}
              </button>
            ))}
          </div>
        </div>
        {grouped.length === 0 && <p className="py-16 text-center text-graphite">No key points yet. Add a PDF to get started.</p>}
        {grouped.map((g) => (
          <article key={g.docId} className="mb-12">
            {project.docs.length > 1 && <h2 className="mb-4 border-b border-rule pb-2 text-lg font-bold text-ink">{docName(g.docId)}</h2>}
            {g.sections.map((s) => (
              <section key={s.name} className="mb-7">
                <h3 className="mb-2 text-sm font-semibold text-graphite">{s.name}</h3>
                <ul className="space-y-3">
                  {s.items.map((k) => (
                    <li key={k.id} className="book relative pl-5 text-[16px] text-ink before:absolute before:left-0 before:top-[0.7em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-rule-strong">
                      <TermText text={k.sentence} /> <Cite source={k} showDoc={false} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </article>
        ))}
      </div>
    </div>
  );
}
