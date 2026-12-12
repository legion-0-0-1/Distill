import { Check, X } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { conceptLabel } from '../../engine/graph/view';
import { buildTest, isCorrect, type Question } from '../../engine/practice';
import { Cite } from '../components/Cite';
import { Button, cx, topicColor } from '../components/ui';
import { useProjectView } from '../hooks';
import { useStore } from '../store';

const LENGTHS = [10, 20, 30];

/** A mixed paper answered in one go and marked at the end, like an exam. */
export function PracticeTest() {
  const view = useProjectView()!;
  const dueNow = useStore((s) => s.dueNow);
  const notify = useStore((s) => s.notify);
  const openSearch = useStore((s) => s.openSearch);
  const [count, setCount] = useState(10);
  const [topic, setTopic] = useState('all');
  const [paper, setPaper] = useState<Question[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [marked, setMarked] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // Start each step at the top: a new paper, or the result.
  useLayoutEffect(() => {
    if (paper) top.current?.closest('.overflow-y-auto')?.scrollTo({ top: 0 });
  }, [paper, marked]);

  const enough = useMemo(() => view.concepts.filter((c) => c.definitions.length).length >= 4, [view]);
  if (!enough) {
    return <p className="rounded-xl border border-rule bg-sheet px-8 py-16 text-center text-graphite">A test needs at least four defined terms. Add more material to get started.</p>;
  }

  const begin = (questions: Question[]) => {
    setPaper(questions);
    setAnswers({});
    setMarked(false);
  };

  if (!paper) {
    const start = () => {
      const questions = buildTest(view, count, topic === 'all' ? null : topic);
      if (questions.length) begin(questions);
      else notify('That topic has no definitions to ask about. Pick another one.');
    };
    return (
      <div ref={top} className="rounded-xl border border-rule bg-sheet px-8 py-8">
        <h2 className="text-lg font-bold text-ink">Set up a practice test</h2>
        <p className="mt-1 max-w-prose text-sm text-graphite">Choose the term, type the term, and true or false, in random order. You see the answers and their pages after you finish.</p>
        <div className="mt-6 flex flex-wrap items-end gap-6">
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold text-ink">Questions</legend>
            <div className="flex rounded-lg border border-rule bg-sheet p-1 text-sm">
              {LENGTHS.map((n) => (
                <button key={n} aria-pressed={count === n} onClick={() => setCount(n)} className={cx('h-7 rounded-md px-4 tabular-nums', count === n ? 'bg-ink text-sheet' : 'text-graphite hover:text-ink')}>
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="text-sm font-semibold text-ink">
            <span className="mb-1.5 block">Topic</span>
            <select value={topic} onChange={(e) => setTopic(e.target.value)} className="h-9 rounded-md border border-rule bg-sheet px-2 font-normal text-ink">
              <option value="all">All topics</option>
              {view.topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <span className="flex-1" />
          <Button variant="primary" onClick={start}>
            Start test
          </Button>
        </div>
      </div>
    );
  }

  const right = paper.filter((q) => isCorrect(q, answers[q.id])).length;
  const missed = paper.filter((q) => !isCorrect(q, answers[q.id]));
  const answered = paper.filter((q) => answers[q.id]?.trim()).length;

  return (
    <div ref={top}>
      {marked && (
        <Result
          paper={paper}
          answers={answers}
          right={right}
          onNew={() => setPaper(null)}
          onRetry={missed.length ? () => begin(missed) : undefined}
          onCards={
            missed.length
              ? () => {
                  const n = dueNow(missed.map((q) => q.conceptId));
                  notify(n ? `${n} ${n === 1 ? 'flashcard is' : 'flashcards are'} first in line now.` : 'These terms have no flashcards.');
                }
              : undefined
          }
        />
      )}
      <ol className="space-y-4">
        {paper.map((q, i) => {
          const given = answers[q.id];
          const ok = isCorrect(q, given);
          const set = (v: string) => setAnswers((a) => ({ ...a, [q.id]: v }));
          const concept = view.conceptById.get(q.conceptId);
          return (
            <li key={q.id} className={cx('rounded-xl border bg-sheet px-6 py-5', marked && !ok ? 'border-danger/50' : 'border-rule')}>
              <div className="flex gap-4">
                <span className="w-6 shrink-0 pt-0.5 text-right font-semibold tabular-nums text-graphite">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="book text-[17px] text-ink">{q.prompt}</p>
                  {q.kind === 'type' ? (
                    <input
                      value={given ?? ''}
                      onChange={(e) => set(e.target.value)}
                      disabled={marked}
                      placeholder="Type the missing term"
                      aria-label={`Answer to question ${i + 1}`}
                      autoComplete="off"
                      spellCheck={false}
                      className="mt-3 h-10 w-full max-w-sm rounded-md border border-rule-strong bg-sheet px-3 text-ink outline-none placeholder:text-pencil focus:border-focus disabled:opacity-80"
                    />
                  ) : (
                    <div role="radiogroup" aria-label={`Answer to question ${i + 1}`} className={cx('mt-3 grid gap-2', q.kind === 'choice' ? 'sm:grid-cols-2' : 'max-w-sm grid-cols-2')}>
                      {(q.kind === 'choice' ? q.options : [{ id: 'true', label: 'True' }, { id: 'false', label: 'False' }]).map((o) => {
                        const chosen = given === o.id;
                        const isAnswer = o.id === q.answer;
                        return (
                          <button
                            key={o.id}
                            role="radio"
                            aria-checked={chosen}
                            disabled={marked}
                            onClick={() => set(o.id)}
                            className={cx(
                              'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-[15px] font-semibold transition-colors',
                              marked && isAnswer
                                ? 'border-ink bg-marker text-marker-ink'
                                : marked && chosen
                                  ? 'border-danger/50 bg-danger/5 text-danger'
                                  : chosen
                                    ? 'border-ink bg-ink text-sheet'
                                    : 'border-rule text-ink enabled:hover:border-rule-strong enabled:hover:bg-sheet-2 disabled:opacity-60',
                            )}
                          >
                            {o.label}
                            {marked && isAnswer && <Check className="h-4 w-4 shrink-0" />}
                            {marked && chosen && !isAnswer && <X className="h-4 w-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {marked && (
                    <p className="mt-3 text-sm text-graphite">
                      <span className={cx('font-semibold', ok ? 'text-ink' : 'text-danger')}>{ok ? 'Correct.' : given?.trim() ? 'Not quite.' : 'Not answered.'}</span>{' '}
                      {q.kind === 'type' && (!ok || given?.trim().toLowerCase() !== q.answer.toLowerCase()) && `The term is ${q.answer}. `}
                      {q.kind === 'truefalse' && q.answer === 'false' && `It should read: ${q.correction} `}
                      {concept && (
                        <button onClick={() => openSearch(concept.label)} className="underline decoration-rule-strong underline-offset-2 hover:text-ink">
                          Read about {conceptLabel(concept)}
                        </button>
                      )}
                      {q.source && (
                        <>
                          {', '}
                          <Cite source={q.source} className="text-sm" />
                        </>
                      )}
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {!marked && (
        <div className="sticky bottom-4 mt-6 flex items-center gap-4 rounded-xl border border-rule bg-sheet px-6 py-3 shadow-pop">
          <span className="flex-1 text-sm tabular-nums text-graphite">
            {answered} of {paper.length} answered
          </span>
          <Button variant="ghost" onClick={() => setPaper(null)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => setMarked(true)} disabled={!answered}>
            Check answers
          </Button>
        </div>
      )}
    </div>
  );
}

function Result({ paper, answers, right, onNew, onRetry, onCards }: { paper: Question[]; answers: Record<string, string>; right: number; onNew: () => void; onRetry?: () => void; onCards?: () => void }) {
  const view = useProjectView()!;
  const byTopic = useMemo(() => {
    const m = new Map<string, { right: number; total: number }>();
    for (const q of paper) {
      const id = view.conceptById.get(q.conceptId)?.topicId;
      if (!id) continue;
      const t = m.get(id) ?? { right: 0, total: 0 };
      m.set(id, { right: t.right + (isCorrect(q, answers[q.id]) ? 1 : 0), total: t.total + 1 });
    }
    // Weakest first: that is what to go back to.
    return [...m.entries()].sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total);
  }, [paper, answers, view]);
  return (
    <section className="mb-6 animate-[d-rise_260ms_cubic-bezier(.2,.8,.2,1)] rounded-xl border border-rule bg-sheet px-8 py-7">
      <h2 className="text-2xl font-bold text-ink">
        You got <span className="marker marker-sweep tabular-nums">{right} of {paper.length}</span> right
      </h2>
      {byTopic.length > 1 && (
        <table className="mt-5 w-full text-sm">
          <caption className="mb-1 text-left text-graphite">By topic, weakest first</caption>
          <tbody>
            {byTopic.map(([id, t]) => {
              const topic = view.topicById.get(id);
              return (
                <tr key={id}>
                  <th scope="row" className="w-44 truncate py-1 pr-4 text-left font-normal text-ink">
                    {topic?.name}
                  </th>
                  <td className="py-1">
                    <span className="block h-2 overflow-hidden rounded-full bg-rule">
                      <span className="block h-full rounded-full" style={{ width: `${(t.right / t.total) * 100}%`, background: topicColor(topic?.color ?? 0) }} />
                    </span>
                  </td>
                  <td className="w-20 py-1 text-right tabular-nums text-graphite">
                    {t.right} of {t.total}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" onClick={onNew}>
          New test
        </Button>
        {onRetry && <Button onClick={onRetry}>Retry the missed ones</Button>}
        {onCards && <Button onClick={onCards}>Put missed terms first in flashcards</Button>}
      </div>
    </section>
  );
}
