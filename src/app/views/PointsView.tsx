import { Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FACT_KINDS, type Fact, type FactKind } from '../../engine/corpus';
import { printHtml, revisionSheetHtml } from '../../export/revisionSheet';
import { useDocName, useFacts } from '../hooks';
import { useStore } from '../store';
import { Cite } from '../components/Cite';
import { TermText } from '../components/TermText';
import { Button, cx } from '../components/ui';

export function PointsView() {
  const project = useStore((s) => s.project);
  const docFilter = useStore((s) => s.docFilter);
  const docName = useDocName();
  const notify = useStore((s) => s.notify);
  const facts = useFacts();
  const [density, setDensity] = useState<'top' | 'all'>('top');
  const [kind, setKind] = useState<FactKind | 'points'>('points');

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
        <div className="mb-5 flex flex-wrap items-end gap-4">
          <div className="min-w-60 flex-1">
            <h1 className="text-2xl font-bold text-ink">{kind === 'points' ? 'Key points' : FACT_KINDS[kind]}</h1>
            <p className="mt-1 max-w-prose text-sm text-graphite">{ABOUT[kind]}</p>
          </div>
          <Button
            size="sm"
            disabled={!facts}
            onClick={() => printHtml(revisionSheetHtml(project, facts ?? [])).catch((e) => notify(e instanceof Error ? e.message : 'The sheet could not be printed.', 'error'))}
          >
            <Printer className="h-4 w-4" /> Print revision sheet
          </Button>
        </div>
        <div className="mb-8 flex flex-wrap items-center gap-1.5 border-b border-rule pb-4">
          <Chip active={kind === 'points'} onClick={() => setKind('points')}>
            Key points
          </Chip>
          {(Object.keys(FACT_KINDS) as FactKind[]).map((k) => {
            const n = facts?.filter((f) => f.kind === k).length ?? 0;
            return n ? (
              <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
                {FACT_KINDS[k]} <span className="cite text-graphite">{n}</span>
              </Chip>
            ) : null;
          })}
          <span className="flex-1" />
          {kind === 'points' && (
            <label className="flex items-center gap-2 text-sm text-graphite">
              <input type="checkbox" checked={density === 'all'} onChange={(e) => setDensity(e.target.checked ? 'all' : 'top')} className="accent-ink" />
              Include minor points
            </label>
          )}
        </div>
        {kind !== 'points' && <Facts facts={(facts ?? []).filter((f) => f.kind === kind)} kind={kind} />}
        {kind === 'points' && (
          <>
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
          </>
        )}
      </div>
    </div>
  );
}

const ABOUT: Record<FactKind | 'points', string> = {
  points: 'The sentences that connect most strongly to the rest of each section, quoted exactly and in reading order. Underlined terms open in the map.',
  formula: 'Every equation written in the text, with the sentence it comes from.',
  number: 'Measurements, amounts and percentages, in reading order.',
  date: 'Years and dates, earliest first.',
  list: 'Sentences that name several things together, a common exam question.',
};

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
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

function Facts({ facts, kind }: { facts: Fact[]; kind: FactKind }) {
  const rows = useMemo(() => (kind === 'date' ? [...facts].sort((a, b) => a.year! - b.year! || a.order - b.order) : facts), [facts, kind]);
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {rows.map((f) => (
        <li key={f.id} className={cx('py-4', (kind === 'date' || kind === 'number') && 'grid gap-x-6 gap-y-1 sm:grid-cols-[170px_1fr]')}>
          {kind === 'list' ? (
            <>
              <p className="font-semibold text-ink">
                <TermText text={f.key} />
              </p>
              <ul className="book my-1.5 list-disc space-y-0.5 pl-5 text-[16px] text-ink marker:text-rule-strong">
                {f.items!.map((x) => (
                  <li key={x}>
                    <TermText text={x} />
                  </li>
                ))}
              </ul>
              <Cite source={f} />
            </>
          ) : (
            <>
              <p className={cx('font-semibold text-ink', kind === 'formula' ? 'text-lg' : 'text-base')}>{f.key}</p>
              {f.sentence.replace(/\.$/, '') !== f.key ? (
                <p className="book text-[15px] text-ink-soft">
                  <TermText text={f.sentence} /> <Cite source={f} />
                </p>
              ) : (
                <Cite source={f} />
              )}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
