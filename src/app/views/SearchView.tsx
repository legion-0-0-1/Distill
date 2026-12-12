import { ArrowUpRight, ClipboardCopy, Download, Map as MapIcon, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { makeFinder, searchAllWords, searchCorpus, type Hit, type Range, type TextSentence } from '../../engine/corpus';
import { mergeTypes, phraseFrom } from '../../engine/graph/route';
import { conceptLabel } from '../../engine/graph/view';
import { matchConcepts } from '../../engine/lookup';
import type { Concept, Relation } from '../../engine/types';
import { download, slug } from '../../export/download';
import { Cite } from '../components/Cite';
import { DiagramSvg } from '../components/DiagramSvg';
import { figureTitle } from '../components/FigureViewer';
import { FigureThumb, ORDER } from '../components/Inspector';
import { Button, cx, topicColor } from '../components/ui';
import { useCorpus, useDiagrams, useDocName, useFacts, useFigures, useProjectView } from '../hooks';
import { useStore } from '../store';

const FIRST = 30;

/** Text with the matched parts under the highlighter. */
function Marked({ text, ranges }: { text: string; ranges: Range[] }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const [a, b] of ranges) {
    if (a < last) continue;
    out.push(
      text.slice(last, a),
      <mark key={a} className="marker bg-transparent">
        {text.slice(a, b)}
      </mark>,
    );
    last = b;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One entry per linked concept, read from this concept's side. */
function connections(relations: Relation[], id: string) {
  const byOther = new Map<string, Relation[]>();
  for (const r of relations) {
    const other = r.from === id ? r.to : r.from;
    byOther.set(other, [...(byOther.get(other) ?? []), r]);
  }
  return [...byOther.entries()]
    .map(([other, rs]) => {
      const rel = mergeTypes(rs)[0];
      return { other, rel, phrase: phraseFrom(rel, id) };
    })
    .sort((a, b) => ORDER.indexOf(a.rel.type) - ORDER.indexOf(b.rel.type) || a.phrase.localeCompare(b.phrase) || b.rel.weight - a.rel.weight);
}

export function SearchView() {
  const query = useStore((s) => s.query);
  const setQuery = useStore((s) => s.setQuery);
  const openSearch = useStore((s) => s.openSearch);
  const notify = useStore((s) => s.notify);
  const project = useStore((s) => s.project);
  const view = useProjectView();
  const corpus = useCorpus();
  const facts = useFacts();
  const allFigures = useFigures();
  const allDiagrams = useDiagrams();
  const docName = useDocName();
  const [forms, setForms] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const q = useDeferredValue(query.trim());

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [q]);

  const found = useMemo(() => {
    if (!view || !corpus || !q) return null;
    const finder = makeFinder(q, forms);
    if (!finder) return null;
    const hits = searchCorpus(corpus, finder);
    const { main, containing } = matchConcepts(view, q);
    const loose = hits.length ? [] : searchAllWords(corpus, q);
    // How many more sentences the looser setting would add, so the switch can say so.
    const withForms = forms ? hits.length : searchCorpus(corpus, makeFinder(q, true)!).length;
    return { finder, hits, main, containing, loose, extra: withForms - hits.length };
  }, [view, corpus, q, forms]);

  const about = useMemo(() => {
    if (!found || !project) return null;
    const { finder, main, hits } = found;
    const has = (t: string | undefined) => !!t && finder(t).length > 0;
    const inHits = new Set(hits.map((h) => h.order));
    return {
      figures: allFigures.filter((f) => (main && f.conceptIds.includes(main.id)) || has(f.caption) || has(f.inner)),
      diagrams: allDiagrams.filter((d) => (main ? d.conceptIds.includes(main.id) : has(d.title))),
      facts: (facts ?? []).filter((f) => inHits.has(f.order)),
      cards: project.cards.filter((c) => (main && c.conceptId === main.id) || has(c.front) || has(c.back)).length,
    };
  }, [found, project, allFigures, allDiagrams, facts]);

  if (!project || !view) return null;

  const notes = () => {
    if (!found) return '';
    const cite = (s: { docId: string; page: number }) => `(${docName(s.docId)}, p. ${s.page})`;
    const out = [`# ${found.main ? conceptLabel(found.main) : q}`, ''];
    if (found.main) {
      if (found.main.aliases.length) out.push(`Also called ${found.main.aliases.join(', ')}.`, '');
      for (const d of found.main.definitions) out.push(`> ${d.text} ${cite(d)}`, '');
      const links = connections(view.byConcept.get(found.main.id) ?? [], found.main.id);
      if (links.length) {
        out.push('## Connections', '');
        for (const l of links) {
          const other = view.conceptById.get(l.other);
          if (other) out.push(`- ${upper(l.phrase)}: ${conceptLabel(other)}`);
        }
        out.push('');
      }
    }
    if (found.hits.length) {
      out.push(`## Every mention (${found.hits.length})`, '');
      for (const h of found.hits) out.push(`- ${h.sentence} ${cite(h)}`);
    }
    return out.join('\n') + '\n';
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(notes());
      notify('Copied with page numbers.');
    } catch {
      notify('The browser did not allow copying. Use Save as notes instead.', 'error');
    }
  };

  const nothing = !!found && !found.main && !found.hits.length;

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-rule bg-sheet px-4 py-4 md:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-pencil" />
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search a word or an exact phrase"
              aria-label="Search everything"
              className="h-12 w-full rounded-lg border border-rule-strong bg-sheet pl-11 pr-4 text-lg text-ink outline-none placeholder:text-pencil focus:border-focus"
            />
          </div>
          <div className="mt-3 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2 text-ink">
              <input type="checkbox" checked={forms} onChange={(e) => setForms(e.target.checked)} className="accent-ink" />
              Also match other forms of the word
              {!!found?.extra && !forms && <span className="text-graphite">({found.extra} more)</span>}
            </label>
            <span className="flex-1" />
            {found && !nothing && (
              <div className="flex gap-2">
                <Button size="sm" onClick={copy}>
                  <ClipboardCopy className="h-4 w-4" /> Copy all
                </Button>
                <Button size="sm" onClick={() => download(notes(), `${slug(q)}.md`, 'text/markdown')}>
                  <Download className="h-4 w-4" /> Save as notes
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div ref={scroller} className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-4 pb-24 pt-7 md:px-8">
          {!corpus ? (
            <p className="py-16 text-center text-graphite">Opening the text…</p>
          ) : !q ? (
            <Suggestions concepts={view.concepts} onPick={openSearch} />
          ) : !found || !about ? null : (
            <>
              {found.main && <ConceptSummary key={found.main.id} c={found.main} query={q} />}

              {nothing && (
                <div className="mb-8">
                  <h1 className="text-xl font-bold text-ink">“{q}” does not appear in your PDFs</h1>
                  <p className="mt-1 text-graphite">
                    {found.extra
                      ? 'Other forms of the word do. Turn on the option above to see them.'
                      : found.loose.length
                        ? `${found.loose.length === 1 ? 'One sentence uses' : `${found.loose.length} sentences use`} all of the words, though not together.`
                        : 'Check the spelling, or try a shorter phrase.'}
                  </p>
                </div>
              )}

              {found.containing.length > 0 && (
                <Part title={found.main ? 'More specific terms' : 'Terms with these words'}>
                  <ul className="flex flex-wrap gap-1.5">
                    {found.containing.slice(0, 24).map((c) => (
                      <TermChip key={c.id} c={c} onPick={openSearch} />
                    ))}
                  </ul>
                </Part>
              )}

              {about.facts.length > 0 && (
                <Part title="Formulas, numbers, dates and lists">
                  <dl className="divide-y divide-rule border-y border-rule">
                    {about.facts.slice(0, 12).map((f) => (
                      <div key={f.id} className="grid gap-x-6 gap-y-1 py-2.5 sm:grid-cols-[200px_1fr]">
                        <dt className="font-semibold text-ink">{f.kind === 'list' ? `List of ${f.items!.length}` : f.key}</dt>
                        <dd className="book text-[15px] text-ink-soft">
                          {f.sentence} <Cite source={f} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </Part>
              )}

              {about.figures.length > 0 && (
                <Part title="Figures from your PDFs">
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {about.figures.slice(0, 12).map((f) => (
                      <FigureThumb key={f.id} id={f.id} title={`${figureTitle(f)}, p. ${f.page}`} ratio={f.width / f.height} />
                    ))}
                  </ul>
                </Part>
              )}

              {about.diagrams.length > 0 && <Diagrams diagrams={about.diagrams} main={found.main} />}

              <Mentions key={`${q}|${forms}`} hits={found.hits.length ? found.hits : found.loose} exact={found.hits.length > 0} q={q} corpus={corpus} cards={about.cards} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-9">
      <h2 className="mb-3 text-base font-bold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function TermChip({ c, onPick }: { c: Concept; onPick: (q: string) => void }) {
  return (
    <li>
      <button onClick={() => onPick(c.label)} className="rounded-full border border-rule bg-sheet px-3 py-1 text-sm text-ink transition-colors hover:border-ink">
        {conceptLabel(c)}
      </button>
    </li>
  );
}

function ConceptSummary({ c, query }: { c: Concept; query: string }) {
  const view = useProjectView()!;
  const { setView, select, openSearch } = useStore();
  const topic = view.topicById.get(c.topicId);
  const links = useMemo(() => {
    const groups = new Map<string, ReturnType<typeof connections>>();
    for (const l of connections(view.byConcept.get(c.id) ?? [], c.id)) groups.set(l.phrase, [...(groups.get(l.phrase) ?? []), l]);
    return [...groups.entries()];
  }, [view, c.id]);
  const otherName = c.label.toLowerCase() !== query.toLowerCase() && c.aliases.some((a) => a.toLowerCase() === query.toLowerCase());

  return (
    <article className="mb-9 overflow-hidden rounded-xl border border-rule bg-sheet">
      <div className="border-l-[6px] px-6 pb-5 pt-5" style={{ borderColor: topicColor(topic?.color ?? 0) }}>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold leading-tight text-ink">
              <span className="marker marker-sweep">{conceptLabel(c)}</span>
            </h1>
            <p className="mt-1 text-sm text-graphite">
              {c.aliases.length > 0 && `${otherName ? 'Found by its other name. ' : ''}Also called ${c.aliases.join(', ')}. `}
              {topic && `In the topic ${topic.name}.`}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setView('map');
              select(c.id);
            }}
          >
            <MapIcon className="h-4 w-4" /> Show on map
          </Button>
        </div>
        {c.definitions.length > 0 && (
          <ul className="mt-4 space-y-3">
            {c.definitions.map((d) => (
              <li key={d.id} className="book max-w-prose text-[17px] text-ink">
                {d.text} <Cite source={d} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {links.length > 0 && (
        <dl className="border-t border-rule px-6 py-4">
          {links.map(([phrase, items]) => (
            <div key={phrase} className="grid gap-x-4 gap-y-1 py-1.5 sm:grid-cols-[160px_1fr]">
              <dt className="flex items-center gap-2 self-start pt-0.5 text-sm text-graphite">
                <span className="h-[3px] w-4 shrink-0 rounded-full" style={{ background: `var(--rel-${items[0].rel.type})` }} />
                {upper(phrase)}
              </dt>
              <dd className="flex flex-wrap gap-x-4 gap-y-1">
                {items.slice(0, 16).map((l) => {
                  const o = view.conceptById.get(l.other);
                  if (!o) return null;
                  return (
                    <button
                      key={l.other}
                      onClick={() => openSearch(o.label)}
                      title={l.rel.evidence[0]?.sentence}
                      className="text-left font-semibold text-ink underline decoration-rule-strong underline-offset-[3px] hover:decoration-ink"
                    >
                      {conceptLabel(o)}
                    </button>
                  );
                })}
                {items.length > 16 && <span className="text-sm text-graphite">and {items.length - 16} more</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}

function Diagrams({ diagrams, main }: { diagrams: ReturnType<typeof useDiagrams>; main: Concept | null }) {
  const openSearch = useStore((s) => s.openSearch);
  const showDiagram = useStore((s) => s.showDiagram);
  const view = useProjectView()!;
  return (
    <Part title={diagrams.length === 1 ? 'Diagram' : 'Diagrams'}>
      <ul className="space-y-4">
        {diagrams.slice(0, 4).map((d) => (
          <li key={d.id} className="rounded-lg border border-rule bg-sheet">
            <div className="flex items-baseline gap-3 px-4 pb-1 pt-3">
              <h3 className="flex-1 font-semibold text-ink">{d.title}</h3>
              <button onClick={() => showDiagram(d.id)} className="inline-flex items-center gap-1 text-sm text-graphite hover:text-ink">
                Open <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="scroll-thin overflow-x-auto px-3 pb-3">
              <DiagramSvg
                diagram={d}
                selected={main?.id ?? null}
                onConcept={(id) => {
                  const c = view.conceptById.get(id);
                  if (c) openSearch(c.label);
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Part>
  );
}

function Mentions({ hits, exact, q, corpus, cards }: { hits: Hit[]; exact: boolean; q: string; corpus: TextSentence[]; cards: number }) {
  const docName = useDocName();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const multi = useStore((s) => (s.project?.docs.length ?? 0) > 1);
  const index = useMemo(() => new Map(corpus.map((s, i) => [s.order, i])), [corpus]);
  const groups = useMemo(() => {
    const m = new Map<string, { title: string; hits: Hit[] }>();
    for (const h of all ? hits : hits.slice(0, FIRST)) {
      // A matching heading belongs with the text under it.
      const section = h.heading ? h.sentence : h.section[h.section.length - 1];
      const title = [multi ? docName(h.docId) : '', section ?? ''].filter(Boolean).join(', ') || docName(h.docId);
      const key = `${h.docId}|${title}`;
      m.set(key, { title, hits: [...(m.get(key)?.hits ?? []), h] });
    }
    return [...m.entries()];
  }, [hits, all, multi, docName]);
  if (!hits.length) return null;
  const times = hits.reduce((n, h) => n + h.ranges.length, 0);
  const pages = new Set(hits.map((h) => `${h.docId}:${h.page}`)).size;

  const around = (h: Hit, step: -1 | 1) => {
    const s = corpus[(index.get(h.order) ?? 0) + step];
    return s && s.docId === h.docId && !s.heading ? s.sentence : '';
  };

  return (
    <Part title={exact ? 'Every mention in the text' : 'Closest sentences'}>
      {exact && (
        <p className="-mt-2 mb-4 text-sm text-graphite">
          “{q}” appears {plural(times, 'time')} in {plural(hits.length, 'sentence')} on {plural(pages, 'page')}
          {cards > 0 && `, and on ${plural(cards, 'flashcard')}`}.
        </p>
      )}
      {groups.map(([key, g]) => (
        <div key={key} className="mb-6">
          <h3 className="mb-2 text-sm font-semibold text-graphite">{g.title}</h3>
          <ul className="space-y-3 border-l-2 border-rule pl-4">
            {g.hits.map((h) => (
              <li key={h.order} className={cx('book text-[16px] text-ink', h.heading && 'font-semibold')}>
                {open.has(h.order) && <span className="text-graphite">{around(h, -1)} </span>}
                <Marked text={h.sentence} ranges={h.ranges} />
                {open.has(h.order) && <span className="text-graphite"> {around(h, 1)}</span>} <Cite source={h} showDoc={false} />
                {!h.heading && !open.has(h.order) && (around(h, -1) || around(h, 1)) && (
                  <button
                    onClick={() => setOpen((s) => new Set(s).add(h.order))}
                    className="cite ml-2 text-xs text-graphite underline decoration-rule-strong underline-offset-2 hover:text-ink"
                  >
                    Show around it
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!all && hits.length > FIRST && <Button onClick={() => setAll(true)}>Show all {hits.length} sentences</Button>}
    </Part>
  );
}

function Suggestions({ concepts, onPick }: { concepts: Concept[]; onPick: (q: string) => void }) {
  const top = useMemo(() => [...concepts].sort((a, b) => b.score - a.score).slice(0, 14), [concepts]);
  return (
    <div className="max-w-prose">
      <h1 className="text-xl font-bold text-ink">Search all of your text</h1>
      <p className="mt-1 text-graphite">
        Type a term to see its definition, connections, figures, diagrams and every sentence that uses it. Phrases are matched word for word, so this also finds text that is not on the map.
      </p>
      <ul className="mt-5 flex flex-wrap gap-1.5">
        {top.map((c) => (
          <TermChip key={c.id} c={c} onPick={onPick} />
        ))}
      </ul>
    </div>
  );
}
