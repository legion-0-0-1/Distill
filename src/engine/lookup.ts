/** Works out which concepts a search is about. */
import { makeFinder } from './corpus';
import type { ProjectView } from './graph/view';
import { phraseKey } from './nlp/text';
import type { Concept } from './types';

const norm = (s: string) => s.toLowerCase().replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
const names = (c: Concept) => [c.label, ...c.aliases];

export interface ConceptMatch {
  /** The concept this search names, if it names one. */
  main: Concept | null;
  /** Other concepts whose name contains the words searched for. */
  containing: Concept[];
}

export function matchConcepts(view: ProjectView, query: string): ConceptMatch {
  const q = norm(query);
  if (!q) return { main: null, containing: [] };
  const key = phraseKey(q);
  const byScore = [...view.concepts].sort((a, b) => b.score - a.score);
  const main =
    byScore.find((c) => norm(c.label) === q) ??
    byScore.find((c) => names(c).some((n) => norm(n) === q)) ??
    (key ? byScore.find((c) => names(c).some((n) => phraseKey(n) === key)) : undefined) ??
    null;
  const find = makeFinder(q, true);
  const containing = find ? byScore.filter((c) => c !== main && names(c).some((n) => find(n).length > 0)) : [];
  return { main, containing };
}
