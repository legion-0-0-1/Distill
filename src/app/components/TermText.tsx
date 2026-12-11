import { useMemo, type ReactNode } from 'react';
import { useProjectView } from '../hooks';
import { useStore } from '../store';

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Builds one matcher for every concept label and alias. */
export function useTermMatcher() {
  const view = useProjectView();
  return useMemo(() => {
    if (!view || !view.concepts.length) return null;
    const map = new Map<string, string>();
    const forms: string[] = [];
    for (const c of view.concepts) {
      for (const f of [c.label, ...c.aliases]) {
        const k = f.toLowerCase();
        if (k.length < 3 || map.has(k)) continue;
        map.set(k, c.id);
        forms.push(f);
      }
    }
    forms.sort((a, b) => b.length - a.length);
    const re = new RegExp(`\\b(${forms.map(escape).join('|')})(?:s|es)?\\b`, 'gi');
    return { re, map };
  }, [view]);
}

/** Renders text with known concepts underlined and clickable. */
export function TermText({ text }: { text: string }) {
  const m = useTermMatcher();
  const select = useStore((s) => s.select);
  if (!m) return <>{text}</>;
  const out: ReactNode[] = [];
  let last = 0;
  m.re.lastIndex = 0;
  for (const hit of text.matchAll(m.re)) {
    const id = m.map.get(hit[1].toLowerCase());
    if (!id) continue;
    if (hit.index! > last) out.push(text.slice(last, hit.index));
    out.push(
      <button
        key={hit.index}
        onClick={(e) => {
          e.stopPropagation();
          select(id);
        }}
        className="rounded-sm text-inherit underline decoration-marker decoration-[3px] underline-offset-[3px] hover:bg-marker-soft"
      >
        {hit[0]}
      </button>,
    );
    last = hit.index! + hit[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
