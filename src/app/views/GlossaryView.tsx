import { Search, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { conceptLabel } from '../../engine/graph/view';
import { useProjectView } from '../hooks';
import { useStore } from '../store';
import { Cite } from '../components/Cite';
import { cx, topicColor } from '../components/ui';

export function GlossaryView() {
  const view = useProjectView();
  const select = useStore((s) => s.select);
  const selected = useStore((s) => s.selected);
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState<string>('all');
  const [onlyDefined, setOnlyDefined] = useState(true);
  const [onlyStarred, setOnlyStarred] = useState(false);

  const entries = useMemo(() => {
    if (!view) return [];
    const s = q.trim().toLowerCase();
    return view.concepts
      .filter((c) => (topic === 'all' ? true : c.topicId === topic))
      .filter((c) => (onlyDefined ? c.definitions.length > 0 : true))
      .filter((c) => (onlyStarred ? c.starred : true))
      .filter(
        (c) =>
          !s ||
          c.label.toLowerCase().includes(s) ||
          c.aliases.some((a) => a.toLowerCase().includes(s)) ||
          c.definitions.some((d) => d.text.toLowerCase().includes(s)),
      )
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
  }, [view, q, topic, onlyDefined, onlyStarred]);

  const groups = useMemo(() => {
    const m = new Map<string, typeof entries>();
    for (const e of entries) {
      const ch = e.label[0]?.toUpperCase() ?? '#';
      const key = /[A-Z]/.test(ch) ? ch : '#';
      m.set(key, [...(m.get(key) ?? []), e]);
    }
    return [...m.entries()];
  }, [entries]);

  if (!view) return null;
  const definedCount = view.concepts.filter((c) => c.definitions.length).length;

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-rule bg-sheet px-8 py-4">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pencil" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search terms and definitions"
              aria-label="Search the glossary"
              className="h-9 w-full rounded-md border border-rule bg-sheet-2 pl-8 pr-3 text-sm text-ink outline-none placeholder:text-pencil focus:border-focus focus:bg-sheet"
            />
          </div>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            aria-label="Topic"
            className="h-9 rounded-md border border-rule bg-sheet px-2 text-sm text-ink"
          >
            <option value="all">All topics</option>
            {view.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm text-graphite">
            <input type="checkbox" checked={onlyDefined} onChange={(e) => setOnlyDefined(e.target.checked)} className="accent-ink" />
            Defined terms only
          </label>
          <label className="flex items-center gap-2 text-sm text-graphite">
            <input type="checkbox" checked={onlyStarred} onChange={(e) => setOnlyStarred(e.target.checked)} className="accent-ink" />
            Starred
          </label>
        </div>
      </div>

      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-8 pb-24 pt-6">
          <p className="mb-6 text-sm text-graphite">
            {entries.length} of {view.concepts.length} terms. {definedCount} have a definition sentence in your sources.
          </p>
          {groups.length === 0 && <p className="py-16 text-center text-graphite">No terms match. Try a shorter search or turn off the filters.</p>}
          {groups.map(([letter, items]) => (
            <section key={letter} className="mb-8">
              <h2 className="sticky top-0 z-10 -mx-2 mb-2 bg-paper/95 px-2 py-1 text-2xl font-bold text-ink backdrop-blur" id={`g-${letter}`}>
                {letter}
              </h2>
              <dl className="divide-y divide-rule border-y border-rule">
                {items.map((c) => {
                  const d = c.definitions[0];
                  const t = view.topicById.get(c.topicId);
                  return (
                    <div
                      key={c.id}
                      className={cx('grid cursor-pointer grid-cols-[minmax(160px,220px)_1fr] gap-6 px-2 py-4 transition-colors hover:bg-sheet', selected === c.id && 'bg-sheet')}
                      onClick={() => select(c.id)}
                    >
                      <dt>
                        <p className="flex items-center gap-1.5 font-semibold text-ink">
                          <span className={cx(selected === c.id && 'marker')}>{conceptLabel(c)}</span>
                          {c.starred && <Star className="h-3.5 w-3.5 text-graphite" fill="currentColor" />}
                        </p>
                        {c.aliases.length > 0 && <p className="mt-0.5 text-xs text-graphite">{c.aliases.join(', ')}</p>}
                        {t && (
                          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-pencil">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: topicColor(t.color) }} />
                            {t.name}
                          </p>
                        )}
                      </dt>
                      <dd>
                        {d ? (
                          <>
                            <p className="book text-[15px] text-ink">{d.text}</p>
                            <p className="mt-1">
                              <Cite source={d} />
                              {c.definitions.length > 1 && <span className="ml-2 text-xs text-pencil">and {c.definitions.length - 1} more</span>}
                            </p>
                          </>
                        ) : c.mentions[0] ? (
                          <>
                            <p className="book text-[15px] italic text-graphite">{c.mentions[0].sentence}</p>
                            <Cite source={c.mentions[0]} />
                          </>
                        ) : null}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
