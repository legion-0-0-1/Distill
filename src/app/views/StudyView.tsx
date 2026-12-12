import { Check, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fsrs, Rating, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import { conceptLabel } from '../../engine/graph/view';
import { blankOut, shuffle } from '../../engine/practice';
import type { Card } from '../../engine/types';
import { useProjectView } from '../hooks';
import { useStore } from '../store';
import { Cite } from '../components/Cite';
import { Button, cx, Kbd, topicColor } from '../components/ui';
import { PracticeTest } from './PracticeTest';

const scheduler = fsrs({ enable_fuzz: true });
const NEW_PER_SESSION = 20;

function toFsrs(c: Card): FsrsCard {
  return {
    due: new Date(c.due),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduled_days: c.scheduledDays,
    learning_steps: c.learningSteps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.lastReview ? new Date(c.lastReview) : undefined,
  } as FsrsCard;
}

function fromFsrs(base: Card, f: FsrsCard): Card {
  return {
    ...base,
    due: new Date(f.due).toISOString(),
    stability: f.stability,
    difficulty: f.difficulty,
    scheduledDays: f.scheduled_days,
    learningSteps: f.learning_steps,
    reps: f.reps,
    lapses: f.lapses,
    state: f.state as number,
    lastReview: f.last_review ? new Date(f.last_review).toISOString() : undefined,
  };
}

function interval(from: Date, to: Date) {
  const mins = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60000));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h`;
  const days = Math.round(hrs / 24);
  if (days < 31) return `${days} d`;
  const months = Math.round(days / 30);
  return months < 12 ? `${months} mo` : `${(days / 365).toFixed(1)} y`;
}

export function StudyView() {
  const [mode, setMode] = useState<'cards' | 'quiz' | 'test'>('cards');
  const project = useStore((s) => s.project);
  if (!project) return null;
  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-8 pb-24 pt-8">
        <div className="mb-8 flex flex-wrap items-end gap-4">
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-ink">Study</h1>
            <p className="mt-1 text-sm text-graphite">{mode === 'cards' ? 'Cards come back just before you would forget them, scheduled with the FSRS method.' : 'Every question is written from the sentences in your PDFs.'}</p>
          </div>
          <div className="flex rounded-lg border border-rule bg-sheet p-1 text-[13px]" role="tablist">
            {(['cards', 'quiz', 'test'] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={cx('h-7 rounded-md px-3', mode === m ? 'bg-ink text-sheet' : 'text-graphite hover:text-ink')}
              >
                {m === 'cards' ? 'Flashcards' : m === 'quiz' ? 'Quick quiz' : 'Practice test'}
              </button>
            ))}
          </div>
        </div>
        {mode === 'cards' ? <Flashcards /> : mode === 'quiz' ? <Quiz /> : <PracticeTest />}
      </div>
    </div>
  );
}

function Flashcards() {
  const project = useStore((s) => s.project)!;
  const updateCard = useStore((s) => s.updateCard);
  const [revealed, setRevealed] = useState(false);
  const [sessionNew, setSessionNew] = useState(0);
  const [done, setDone] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const hidden = useMemo(() => new Set(project.edits.hiddenConcepts), [project.edits.hiddenConcepts]);

  const cards = useMemo(() => project.cards.filter((c) => !c.conceptId || !hidden.has(c.conceptId)), [project.cards, hidden]);
  const stats = useMemo(() => {
    const due = cards.filter((c) => c.state !== 0 && new Date(c.due) <= now);
    const fresh = cards.filter((c) => c.state === 0);
    const learned = cards.filter((c) => c.state === 2);
    return { due, fresh, learned };
  }, [cards, now]);

  const queue = useMemo(() => {
    const due = [...stats.due].sort((a, b) => +new Date(a.due) - +new Date(b.due));
    const fresh = sessionNew < NEW_PER_SESSION ? stats.fresh.slice(0, NEW_PER_SESSION - sessionNew) : [];
    return [...due, ...fresh];
  }, [stats, sessionNew]);

  const current = queue[0];
  const preview = useMemo(() => (current ? scheduler.repeat(toFsrs(current), now) : null), [current, now]);

  const rate = useCallback(
    (rating: Grade) => {
      if (!current) return;
      const t = new Date();
      const { card } = scheduler.next(toFsrs(current), t, rating);
      if (current.state === 0) setSessionNew((n) => n + 1);
      updateCard(fromFsrs(current, card));
      setRevealed(false);
      setDone((n) => n + 1);
      setNow(new Date());
    },
    [current, updateCard],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if (!current) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        rate([Rating.Again, Rating.Hard, Rating.Good, Rating.Easy][Number(e.key) - 1] as Grade);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, revealed, rate]);

  return (
    <>
      <dl className="mb-6 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-rule bg-rule text-center">
        {[
          ['Due now', stats.due.length],
          ['New', stats.fresh.length],
          ['Learned', stats.learned.length],
        ].map(([k, v]) => (
          <div key={k} className="bg-sheet px-4 py-3">
            <dd className="text-xl font-bold tabular-nums text-ink">{v}</dd>
            <dt className="text-xs text-graphite">{k}</dt>
          </div>
        ))}
      </dl>

      {!current ? (
        <div className="rounded-xl border border-rule bg-sheet px-8 py-16 text-center">
          <p className="text-lg font-semibold text-ink">{done ? `Done for now. You reviewed ${done} ${done === 1 ? 'card' : 'cards'}.` : 'Nothing is due right now.'}</p>
          <p className="mt-1 text-sm text-graphite">
            {stats.fresh.length ? 'Start another round to learn more new cards.' : 'Cards come back on their own as they fall due.'}
          </p>
          {stats.fresh.length > 0 && (
            <Button className="mt-5" variant="primary" onClick={() => setSessionNew(0)}>
              Learn {Math.min(NEW_PER_SESSION, stats.fresh.length)} new cards
            </Button>
          )}
        </div>
      ) : (
        <div key={current.id} className="animate-[d-deal_320ms_cubic-bezier(.2,.8,.2,1)] rounded-xl border border-rule bg-sheet shadow-lift">
          <div className="flex items-center justify-between border-b border-rule px-6 py-3 text-xs text-graphite">
            <span>{current.kind === 'definition' ? 'Recall the definition' : 'Fill in the missing term'}</span>
            <span>{queue.length} left in this session</span>
          </div>
          <div className="min-h-[260px] px-8 py-10">
            {current.kind === 'definition' ? (
              <p className="text-center text-3xl font-bold text-ink">{current.front.charAt(0).toUpperCase() + current.front.slice(1)}</p>
            ) : (
              <p className="book text-center text-xl text-ink">
                {current.front.split('_____').map((part, i, arr) => (
                  <span key={i}>
                    {part}
                    {i < arr.length - 1 &&
                      (revealed ? <span className="marker marker-sweep font-semibold">{current.back}</span> : <span className="mx-1 inline-block w-24 border-b-2 border-ink align-baseline" />)}
                  </span>
                ))}
              </p>
            )}
            {revealed && current.kind === 'definition' && (
              <div className="mx-auto mt-8 max-w-xl animate-[d-rise_260ms_cubic-bezier(.2,.8,.2,1)] border-t border-rule pt-6">
                <p className="book text-lg text-ink">{current.back}</p>
                <Cite source={current.source} className="mt-2" />
              </div>
            )}
            {revealed && current.kind === 'cloze' && (
              <p className="mt-6 text-center">
                <Cite source={current.source} />
              </p>
            )}
          </div>
          <div className="border-t border-rule px-6 py-4">
            {!revealed ? (
              <div className="flex justify-center">
                <Button variant="primary" onClick={() => setRevealed(true)} className="min-w-48">
                  Show answer <Kbd>Space</Kbd>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    [Rating.Again, 'Again', '1'],
                    [Rating.Hard, 'Hard', '2'],
                    [Rating.Good, 'Good', '3'],
                    [Rating.Easy, 'Easy', '4'],
                  ] as const
                ).map(([r, label, key]) => (
                  <button
                    key={label}
                    onClick={() => rate(r as Grade)}
                    className={cx(
                      'flex flex-col items-center rounded-lg border px-3 py-2 transition-colors',
                      r === Rating.Good ? 'border-ink bg-ink text-sheet hover:bg-ink-soft' : 'border-rule bg-sheet text-ink hover:border-rule-strong hover:bg-sheet-2',
                    )}
                  >
                    <span className="text-sm font-semibold">{label}</span>
                    <span className={cx('text-xs', r === Rating.Good ? 'text-sheet/70' : 'text-graphite')}>
                      {preview ? interval(now, new Date(preview[r as Grade].card.due)) : ''} <span className="opacity-60">({key})</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <TopicProgress cards={cards} />
    </>
  );
}

/** How much of each topic has been learned, weakest first. */
function TopicProgress({ cards }: { cards: Card[] }) {
  const view = useProjectView()!;
  const rows = useMemo(() => {
    const m = new Map<string, { learned: number; total: number }>();
    for (const c of cards) {
      const topic = c.conceptId && view.conceptById.get(c.conceptId)?.topicId;
      if (!topic) continue;
      const t = m.get(topic) ?? { learned: 0, total: 0 };
      m.set(topic, { learned: t.learned + (c.state === 2 ? 1 : 0), total: t.total + 1 });
    }
    return [...m.entries()].sort((x, y) => x[1].learned / x[1].total - y[1].learned / y[1].total);
  }, [cards, view]);
  if (rows.length < 2) return null;
  return (
    <section className="mt-10">
      <h2 className="mb-2 text-base font-bold text-ink">Progress by topic</h2>
      <ul className="divide-y divide-rule border-y border-rule text-sm">
        {rows.map(([id, t]) => {
          const topic = view.topicById.get(id);
          return (
            <li key={id} className="flex items-center gap-4 py-2">
              <span className="w-40 truncate text-ink">{topic?.name}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-rule">
                <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${(t.learned / t.total) * 100}%`, background: topicColor(topic?.color ?? 0) }} />
              </span>
              <span className="w-28 text-right tabular-nums text-graphite">
                {t.learned} of {t.total} learned
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Quiz() {
  const view = useProjectView()!;
  const pool = useMemo(() => view.concepts.filter((c) => c.definitions.length), [view]);
  const [seed, setSeed] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });

  const q = useMemo(() => {
    if (pool.length < 4) return null;
    const target = pool[Math.floor(Math.random() * pool.length)];
    const sameTopic = pool.filter((c) => c.id !== target.id && c.topicId === target.topicId);
    const others = pool.filter((c) => c.id !== target.id && c.topicId !== target.topicId);
    const distractors = [...shuffle(sameTopic), ...shuffle(others)].slice(0, 3);
    const d = target.definitions[0];
    const text = blankOut(d.text, target);
    return { target, text, source: d, options: shuffle([target, ...distractors]) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, seed]);

  if (!q) return <p className="rounded-xl border border-rule bg-sheet px-8 py-16 text-center text-graphite">A quiz needs at least four defined terms. Add more material to get started.</p>;

  const answer = (id: string) => {
    if (picked) return;
    setPicked(id);
    setScore((s) => ({ right: s.right + (id === q.target.id ? 1 : 0), total: s.total + 1 }));
  };

  return (
    <div className="rounded-xl border border-rule bg-sheet shadow-lift">
      <div className="flex items-center justify-between border-b border-rule px-6 py-3 text-xs text-graphite">
        <span>Which term matches this definition?</span>
        <span className="tabular-nums">
          {score.right} of {score.total} correct
        </span>
      </div>
      <div className="px-8 py-8">
        <p className="book text-lg text-ink">{q.text}</p>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          {q.options.map((o) => {
            const isRight = o.id === q.target.id;
            const state = !picked ? 'idle' : isRight ? 'right' : o.id === picked ? 'wrong' : 'idle';
            return (
              <button
                key={o.id}
                onClick={() => answer(o.id)}
                disabled={!!picked}
                className={cx(
                  'flex items-center justify-between rounded-lg border px-4 py-3 text-left font-semibold transition-colors',
                  state === 'right' && 'border-ink bg-marker text-marker-ink',
                  state === 'wrong' && 'border-danger/50 bg-danger/5 text-danger',
                  state === 'idle' && 'border-rule text-ink enabled:hover:border-rule-strong enabled:hover:bg-sheet-2 disabled:opacity-60',
                )}
              >
                {conceptLabel(o)}
                {state === 'right' && <Check className="h-4 w-4" />}
                {state === 'wrong' && <X className="h-4 w-4" />}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-rule px-6 py-4">
        {picked ? <Cite source={q.source} /> : <span />}
        <div className="flex gap-2">
          {score.total > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setScore({ right: 0, total: 0 })}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset score
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={!picked}
            onClick={() => {
              setPicked(null);
              setSeed((s) => s + 1);
            }}
          >
            Next question
          </Button>
        </div>
      </div>
    </div>
  );
}
