/// <reference lib="webworker" />
import { analyze, type AnalyzeInput } from './analyze';

export type WorkerRequest = { type: 'analyze'; input: AnalyzeInput };
export type WorkerResponse =
  | { type: 'progress'; stage: string; fraction: number }
  | { type: 'done'; project: ReturnType<typeof analyze> }
  | { type: 'error'; message: string };

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  if (e.data.type !== 'analyze') return;
  try {
    const project = analyze(e.data.input, (stage, fraction) => {
      (self as unknown as Worker).postMessage({ type: 'progress', stage, fraction } satisfies WorkerResponse);
    });
    (self as unknown as Worker).postMessage({ type: 'done', project } satisfies WorkerResponse);
  } catch (err) {
    (self as unknown as Worker).postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    } satisfies WorkerResponse);
  }
};
