import * as Dialog from '@radix-ui/react-dialog';
import MiniSearch from 'minisearch';
import { Search, TextSearch } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { conceptLabel } from '../../engine/graph/view';
import { useProjectView } from '../hooks';
import { useStore } from '../store';
import { cx, Kbd, topicColor } from './ui';

export function Palette() {
  const { paletteOpen, setPaletteOpen, select, setView, openSearch, view: current } = useStore();
  const view = useProjectView();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);

  const index = useMemo(() => {
    if (!view) return null;
    const ms = new MiniSearch({ fields: ['label', 'aliases', 'definition'], storeFields: ['id'], searchOptions: { boost: { label: 4, aliases: 3 }, prefix: true, fuzzy: 0.2 } });
    ms.addAll(view.concepts.map((c) => ({ id: c.id, label: c.label, aliases: c.aliases.join(' '), definition: c.definitions[0]?.text ?? '' })));
    return ms;
  }, [view]);

  const results = useMemo(() => {
    if (!view) return [];
    if (!q.trim()) return [...view.concepts].sort((a, b) => b.score - a.score).slice(0, 8);
    return (index?.search(q) ?? []).slice(0, 10).map((r) => view.conceptById.get(r.id as string)!).filter(Boolean);
  }, [q, index, view]);

  // While typing, the first row opens the full search; the concepts below it jump to the map.
  const typed = q.trim();
  const offset = typed ? 1 : 0;
  const searchAll = () => {
    openSearch(typed);
    setQ('');
  };

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPaletteOpen]);

  const choose = (id: string) => {
    if (current !== 'map' && current !== 'network' && current !== 'glossary') setView('map');
    select(id);
    setPaletteOpen(false);
    setQ('');
  };

  return (
    <Dialog.Root open={paletteOpen} onOpenChange={setPaletteOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/25 data-[state=open]:animate-[d-fade_140ms_ease-out]" />
        <Dialog.Content className="fixed left-1/2 top-[14vh] z-50 w-[min(600px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-rule bg-sheet shadow-pop outline-none data-[state=open]:animate-[d-pop_180ms_cubic-bezier(.2,.8,.2,1)]">
          <Dialog.Title className="sr-only">Search everything</Dialog.Title>
          <Dialog.Description className="sr-only">Press Enter to see everything about a word or phrase, or pick a concept to find it on the map.</Dialog.Description>
          <div className="flex items-center gap-3 border-b border-rule px-4">
            <Search className="h-4 w-4 text-pencil" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((a) => Math.min(results.length - 1 + offset, a + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                } else if (e.key === 'Enter') {
                  if (typed && active === 0) searchAll();
                  else if (results[active - offset]) choose(results[active - offset].id);
                }
              }}
              placeholder="Search a word or an exact phrase"
              aria-label="Search"
              className="h-12 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-pencil"
            />
          </div>
          <ul className="scroll-thin max-h-[50vh] overflow-y-auto p-1.5" role="listbox">
            {!q.trim() && results.length > 0 && <li className="px-3 pb-1 pt-2 text-xs text-pencil">Most central concepts</li>}
            {typed && (
              <li role="option" aria-selected={active === 0}>
                <button
                  onMouseEnter={() => setActive(0)}
                  onClick={searchAll}
                  className={cx('flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm text-ink', active === 0 && 'bg-sheet-2')}
                >
                  <TextSearch className="-ml-1 h-4 w-4 shrink-0 text-graphite" />
                  <span className="min-w-0 flex-1 truncate">
                    Show everything about <span className="marker font-semibold">{typed}</span>
                  </span>
                  <Kbd>Enter</Kbd>
                </button>
              </li>
            )}
            {typed && results.length > 0 && <li className="px-3 pb-1 pt-2 text-xs text-pencil">Find on the map</li>}
            {results.map((c, n) => [c, n + offset] as const).map(([c, i]) => (
              <li key={c.id} role="option" aria-selected={i === active}>
                <button
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(c.id)}
                  className={cx('flex w-full items-start gap-3 rounded-md px-3 py-2 text-left', i === active && 'bg-sheet-2')}
                >
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: topicColor(view?.topicById.get(c.topicId)?.color ?? 0) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{conceptLabel(c)}</span>
                    {c.definitions[0] && <span className="book block truncate text-[13px] text-graphite">{c.definitions[0].text}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
