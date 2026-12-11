import { useDocName } from '../hooks';
import { useStore } from '../store';
import type { Source } from '../../engine/types';
import { cx } from './ui';

/** A page citation that opens the source page with the sentence highlighted. */
export function Cite({ source, className, showDoc = true }: { source: Source; className?: string; showDoc?: boolean }) {
  const docName = useDocName();
  const openSource = useStore((s) => s.openSource);
  const multi = useStore((s) => (s.project?.docs.length ?? 0) > 1);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openSource({ docId: source.docId, page: source.page, sentence: source.sentence });
      }}
      className={cx('cite inline-flex items-baseline gap-1 rounded text-xs text-graphite underline decoration-rule-strong underline-offset-2 hover:text-ink hover:decoration-ink', className)}
    >
      {showDoc && multi ? `${docName(source.docId)}, ` : ''}p. {source.page}
    </button>
  );
}
