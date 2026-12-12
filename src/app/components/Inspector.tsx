import { Check, EyeOff, Pencil, Plus, Search, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { conceptLabel } from '../../engine/graph/view';
import { RELATION_LABELS, type Relation, type RelationType } from '../../engine/types';
import { DIAGRAM_KINDS } from '../../engine/graph/diagrams';
import { useDiagrams, useDocName, useFigures, useFigureUrl, useProjectView } from '../hooks';
import { figureTitle } from './FigureViewer';
import { useStore } from '../store';
import { Cite } from './Cite';
import { Button, cx, IconButton, topicColor } from './ui';

export const ORDER: RelationType[] = ['is_a', 'part_of', 'causes', 'needs', 'contrasts', 'uses', 'related'];

export function Inspector() {
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const view = useProjectView();
  const concept = selected ? view?.conceptById.get(selected) : undefined;
  if (!view || !concept) return null;
  return (
    <aside
      aria-label="Concept details"
      className="fixed inset-x-0 bottom-0 z-20 flex h-[70dvh] flex-col border-t border-rule bg-sheet shadow-pop max-md:animate-[d-sheet-up_280ms_cubic-bezier(.2,.8,.2,1)] md:static md:z-auto md:h-full md:w-[360px] md:shrink-0 md:animate-[d-slide-in_240ms_cubic-bezier(.2,.8,.2,1)] md:border-l md:border-t-0 md:shadow-none"
    >
      <div key={concept.id} className="flex min-h-0 flex-1 animate-[d-fade_180ms_ease-out] flex-col">
        <InspectorBody conceptId={concept.id} onClose={() => select(null)} />
      </div>
    </aside>
  );
}

function InspectorBody({ conceptId, onClose }: { conceptId: string; onClose: () => void }) {
  const view = useProjectView()!;
  const c = view.conceptById.get(conceptId)!;
  const topic = view.topicById.get(c.topicId);
  const { renameConcept, toggleStar, hideConcept, hideRelation, select, addRelation, openSearch } = useStore();
  const docName = useDocName();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(conceptLabel(c));
  const [linking, setLinking] = useState(false);

  const groups = useMemo(() => {
    const rels = view.byConcept.get(c.id) ?? [];
    const out = new Map<string, { rel: Relation; other: string; outgoing: boolean }[]>();
    for (const r of rels) {
      const outgoing = r.from === c.id;
      const label = outgoing ? RELATION_LABELS[r.type].verb : RELATION_LABELS[r.type].inverse;
      const arr = out.get(label) ?? [];
      arr.push({ rel: r, other: outgoing ? r.to : r.from, outgoing });
      out.set(label, arr);
    }
    const ordered = [...out.entries()].sort(
      (a, b) => ORDER.indexOf(a[1][0].rel.type) - ORDER.indexOf(b[1][0].rel.type) || Number(b[1][0].outgoing) - Number(a[1][0].outgoing),
    );
    return ordered.map(([label, items]) => [label, items.sort((x, y) => y.rel.weight - x.rel.weight)] as const);
  }, [view, c.id]);

  return (
    <>
      <header className="border-b border-rule px-5 pb-4 pt-4">
        <div className="mb-2 flex items-center gap-2">
          {topic && (
            <span className="inline-flex items-center gap-1.5 text-xs text-graphite">
              <span className="h-2 w-2 rounded-full" style={{ background: topicColor(topic.color) }} />
              {topic.name}
            </span>
          )}
          <span className="flex-1" />
          <IconButton label={c.starred ? 'Unstar' : 'Star this concept'} onClick={() => toggleStar(c.id)} active={c.starred}>
            <Star className="h-4 w-4" fill={c.starred ? 'currentColor' : 'none'} />
          </IconButton>
          <IconButton label="Hide from the map" onClick={() => hideConcept(c.id)}>
            <EyeOff className="h-4 w-4" />
          </IconButton>
          <IconButton label="Close" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>
        {editing ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              renameConcept(c.id, draft);
              setEditing(false);
            }}
          >
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
              className="h-9 flex-1 rounded-md border border-rule-strong bg-sheet px-2 text-lg font-semibold text-ink outline-none focus:border-focus"
            />
            <IconButton label="Save name" type="submit">
              <Check className="h-4 w-4" />
            </IconButton>
          </form>
        ) : (
          <h2 className="group flex items-start gap-2 text-xl font-semibold leading-snug text-ink">
            <span>{conceptLabel(c)}</span>
            <button
              onClick={() => setEditing(true)}
              aria-label="Rename"
              className="mt-1 rounded p-1 text-pencil opacity-0 transition-opacity hover:text-ink group-hover:opacity-100 focus:opacity-100"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </h2>
        )}
        {c.aliases.length > 0 && <p className="mt-1 text-sm text-graphite">Also called {c.aliases.join(', ')}</p>}
        <button
          onClick={() => openSearch(c.label)}
          className="mt-2 inline-flex items-center gap-1.5 text-sm text-ink underline decoration-rule-strong underline-offset-[3px] hover:decoration-ink"
        >
          <Search className="h-3.5 w-3.5" /> Show everything about this
        </button>
      </header>

      <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">
        <Section title={c.definitions.length > 1 ? 'Definitions' : 'Definition'}>
          {c.definitions.length ? (
            <ul className="space-y-3">
              {c.definitions.map((d) => (
                <li key={d.id}>
                  <p className="book text-[15px] text-ink">{d.text}</p>
                  <Cite source={d} className="mt-1" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-graphite">No definition sentence was found. Here is how the text uses it:</p>
          )}
          {!c.definitions.length && c.mentions[0] && (
            <div className="mt-2">
              <p className="book text-[15px] text-ink">{c.mentions[0].sentence}</p>
              <Cite source={c.mentions[0]} className="mt-1" />
            </div>
          )}
        </Section>

        <Section
          title="Connections"
          action={
            <button onClick={() => setLinking((v) => !v)} className="inline-flex items-center gap-1 text-xs text-graphite hover:text-ink">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          }
        >
          {linking && <AddLink fromId={c.id} onDone={() => setLinking(false)} onAdd={(to, type) => addRelation(c.id, to, type)} />}
          {groups.length === 0 && !linking && <p className="text-sm text-graphite">No connections found yet.</p>}
          <div className="space-y-4">
            {(() => {
              // Show each supporting sentence once, and never repeat the definition shown above.
              const shown = new Set(c.definitions.map((d) => d.sentence));
              return groups.map(([label, items]) => ({ label, items: items.slice(0, 12).map((it) => {
                const ev = it.rel.evidence[0];
                const showEv = !!ev && it.rel.type !== 'related' && !shown.has(ev.sentence);
                if (ev) shown.add(ev.sentence);
                return { ...it, showEv };
              }) }));
            })().map(({ label, items }) => (
              <div key={label}>
                <p className="mb-1.5 flex items-center gap-2 text-xs font-medium text-graphite">
                  <span className="h-[3px] w-4 rounded-full" style={{ background: `var(--rel-${items[0].rel.type})` }} />
                  {label.charAt(0).toUpperCase() + label.slice(1)}
                </p>
                <ul className="space-y-1">
                  {items.map(({ rel, other, showEv }) => {
                    const oc = view.conceptById.get(other);
                    if (!oc) return null;
                    return (
                      <li key={rel.id} className="group">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => select(other)}
                            className="flex-1 truncate rounded px-1.5 py-1 text-left text-sm text-ink hover:bg-sheet-2"
                          >
                            {conceptLabel(oc)}
                          </button>
                          <button
                            aria-label="Remove this connection"
                            title="Remove this connection"
                            onClick={() => hideRelation(rel.id)}
                            className="rounded p-1 text-pencil opacity-0 hover:text-danger group-hover:opacity-100 focus:opacity-100"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {showEv && (
                          <p className="book mb-1 ml-1.5 border-l-2 border-rule pl-2 text-[13px] text-graphite">
                            {rel.evidence[0].sentence} <Cite source={rel.evidence[0]} />
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </Section>

        <Visuals conceptId={c.id} />

        <Section title="Where it appears">
          <p className="mb-2 text-sm text-graphite">
            Mentioned {c.mentionCount} {c.mentionCount === 1 ? 'time' : 'times'}
          </p>
          <ul className="space-y-2">
            {c.occurrences.map((o) => (
              <li key={o.docId} className="text-sm">
                <p className="mb-1 font-medium text-ink">{docName(o.docId)}</p>
                <div className="flex flex-wrap gap-1">
                  {o.pages.slice(0, 60).map((p) => (
                    <PageChip key={p} docId={o.docId} page={p} sentence={c.mentions.find((m) => m.docId === o.docId && m.page === p)?.sentence} />
                  ))}
                  {o.pages.length > 60 && <span className="text-xs text-pencil">and {o.pages.length - 60} more pages</span>}
                </div>
              </li>
            ))}
          </ul>
        </Section>

        {c.mentions.length > 1 && (
          <Section title="In context">
            <ul className="space-y-3">
              {c.mentions.slice(0, 6).map((m, i) => (
                <li key={i} className="book text-[13.5px] text-ink-soft">
                  {m.sentence} <Cite source={m} />
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}

/** Figures from the PDFs and generated diagrams that include this concept. */
function Visuals({ conceptId }: { conceptId: string }) {
  const figures = useFigures().filter((f) => f.conceptIds.includes(conceptId));
  const diagrams = useDiagrams().filter((d) => d.conceptIds.includes(conceptId));
  const showDiagram = useStore((s) => s.showDiagram);
  if (!figures.length && !diagrams.length) return null;
  return (
    <Section title="Figures and diagrams">
      {figures.length > 0 && (
        <ul className="mb-3 grid grid-cols-2 gap-2">
          {figures.slice(0, 4).map((f) => (
            <FigureThumb key={f.id} id={f.id} title={`${figureTitle(f)}, p. ${f.page}`} ratio={f.width / f.height} />
          ))}
        </ul>
      )}
      {diagrams.length > 0 && (
        <ul className="space-y-1">
          {diagrams.slice(0, 5).map((d) => (
            <li key={d.id}>
              <button onClick={() => showDiagram(d.id)} className="group flex w-full items-baseline gap-2 rounded px-1 py-0.5 text-left text-sm text-ink hover:bg-sheet-2">
                <span className="text-graphite">{DIAGRAM_KINDS[d.kind].name}:</span>
                <span className="underline decoration-rule-strong underline-offset-2 group-hover:decoration-ink">{d.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function FigureThumb({ id, title, ratio }: { id: string; title: string; ratio: number }) {
  const url = useFigureUrl(id);
  const openFigure = useStore((s) => s.openFigure);
  return (
    <li>
      <button onClick={() => openFigure(id)} className="group block w-full overflow-hidden rounded-md border border-rule bg-white text-left hover:border-ink">
        <span className="block h-24 p-1.5">
          {url ? <img src={url} alt="" className="mx-auto h-full w-auto max-w-full object-contain transition-transform duration-300 group-hover:scale-105" style={{ aspectRatio: String(ratio) }} /> : null}
        </span>
        <span className="block truncate border-t border-rule bg-sheet px-2 py-1 text-xs text-graphite">{title}</span>
      </button>
    </li>
  );
}

function PageChip({ docId, page, sentence }: { docId: string; page: number; sentence?: string }) {
  const openSource = useStore((s) => s.openSource);
  return (
    <button
      onClick={() => openSource({ docId, page, sentence })}
      className="cite min-w-8 rounded border border-rule px-1.5 py-0.5 text-xs text-graphite hover:border-ink hover:text-ink"
    >
      {page}
    </button>
  );
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center">
        <h3 className="flex-1 text-sm font-semibold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function AddLink({ fromId, onAdd, onDone }: { fromId: string; onAdd: (to: string, type: RelationType) => void; onDone: () => void }) {
  const view = useProjectView()!;
  const [q, setQ] = useState('');
  const [type, setType] = useState<RelationType>('related');
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return view.concepts.filter((c) => c.id !== fromId && (c.label.toLowerCase().includes(s) || c.aliases.some((a) => a.toLowerCase().includes(s)))).slice(0, 6);
  }, [q, view, fromId]);
  return (
    <div className="mb-4 rounded-lg border border-rule bg-sheet-2 p-3">
      <label className="mb-1 block text-xs font-medium text-graphite" htmlFor="link-type">
        This concept
      </label>
      <select
        id="link-type"
        value={type}
        onChange={(e) => setType(e.target.value as RelationType)}
        className="mb-2 h-8 w-full rounded-md border border-rule bg-sheet px-2 text-sm text-ink"
      >
        {ORDER.map((t) => (
          <option key={t} value={t}>
            {RELATION_LABELS[t].verb}
          </option>
        ))}
      </select>
      <input
        autoFocus
        placeholder="Search for a concept"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-8 w-full rounded-md border border-rule bg-sheet px-2 text-sm text-ink outline-none focus:border-focus"
      />
      <ul className="mt-1">
        {matches.map((m) => (
          <li key={m.id}>
            <button
              onClick={() => {
                onAdd(m.id, type);
                onDone();
              }}
              className={cx('w-full rounded px-2 py-1.5 text-left text-sm text-ink hover:bg-sheet')}
            >
              {conceptLabel(m)}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
