import { Check, CircleAlert, LoaderCircle, Minus } from 'lucide-react';
import { useStore } from '../store';
import { Progress } from './ui';

const STAGE_TEXT = { waiting: 'Waiting', reading: 'Reading pages', ocr: 'Reading scanned pages', done: 'Read', error: 'Could not read', skipped: 'Skipped' } as const;

export function Processing() {
  const processing = useStore((s) => s.processing);
  if (!processing) return null;
  const { files, analyze } = processing;
  const total = files.length ? files.reduce((s, f) => s + (f.stage === 'waiting' ? 0 : f.fraction), 0) / files.length : 1;
  const overall = analyze ? 0.6 + analyze.fraction * 0.4 : total * 0.6;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-paper/70 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Building your map">
      <div className="w-[min(520px,calc(100vw-2rem))] rounded-xl border border-rule bg-sheet p-6 shadow-pop">
        <p className="text-lg font-semibold text-ink">Building your map</p>
        <p className="mb-4 mt-1 text-sm text-graphite" aria-live="polite">
          {analyze ? `${analyze.stage}…` : 'Reading your PDFs on this computer…'}
        </p>
        <Progress value={overall} />
        {files.length > 0 && (
          <ul className="mt-5 space-y-2">
            {files.map((f, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                <span className="grid h-5 w-5 place-items-center text-graphite">
                  {f.stage === 'done' ? (
                    <Check className="h-4 w-4 text-ink" />
                  ) : f.stage === 'error' ? (
                    <CircleAlert className="h-4 w-4 text-danger" />
                  ) : f.stage === 'skipped' ? (
                    <Minus className="h-4 w-4" />
                  ) : f.stage === 'waiting' ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-rule-strong" />
                  ) : (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink">{f.name}</span>
                <span className="shrink-0 text-xs text-pencil">
                  {f.message ?? STAGE_TEXT[f.stage]}
                  {(f.stage === 'reading' || f.stage === 'ocr') && ` ${Math.round(f.fraction * 100)}%`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
