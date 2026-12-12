import { describe, expect, it } from 'vitest';
import { sampleDoc } from '../src/app/sample';
import { analyze } from '../src/engine/analyze';
import { buildCorpus, extractFacts, findFormula, makeFinder, searchAllWords, searchCorpus } from '../src/engine/corpus';
import { bracket, mergeTypes } from '../src/engine/graph/route';
import { buildView } from '../src/engine/graph/view';
import { matchConcepts } from '../src/engine/lookup';
import { buildTest, isCorrect, isRightAnswer, singular } from '../src/engine/practice';

const doc = sampleDoc();
const corpus = buildCorpus([doc]);
const s = (sentence: string, order = 0) => ({ docId: 'd', page: 1, sentence, section: [], heading: false, order });

describe('exact search', () => {
  it('matches whole words only, ignoring case', () => {
    const f = makeFinder('cell')!;
    expect(f('A Cell wall is made of cellulose.')).toEqual([[2, 6]]);
    expect(f('Plant cells')).toEqual([]);
  });
  it('matches other word forms only when asked', () => {
    expect(makeFinder('cell', true)!('Plant cells and cellulose')).toEqual([[6, 11]]);
    expect(makeFinder('enzyme', true)!('Enzymes work.').length).toBe(1);
  });
  it('treats special characters literally', () => {
    expect(makeFinder('C++ (2nd)')!('Learn C++ (2nd) edition').length).toBe(1);
    expect(makeFinder('  ')).toBeNull();
  });
  it('finds a phrase that is not a concept, with its page', () => {
    const hits = searchCorpus(corpus, makeFinder('useful characteristics')!);
    expect(hits.length).toBe(1);
    expect(hits[0].page).toBeGreaterThan(0);
  });
  it('falls back to all words in any order', () => {
    expect(searchCorpus(corpus, makeFinder('starch amylase')!)).toEqual([]);
    expect(searchAllWords(corpus, 'starch amylase').length).toBeGreaterThan(0);
  });
});

describe('facts', () => {
  it('reads formulas', () => {
    expect(findFormula('The equation is speed = distance ÷ time, where time is in seconds.')).toBe('speed = distance ÷ time');
    expect(findFormula('Photosynthesis: 6CO2 + 6H2O → C6H12O6 + 6O2.')).toBe('6CO2 + 6H2O → C6H12O6 + 6O2');
    expect(findFormula('No formula here.')).toBeNull();
  });
  it('reads numbers, dates and lists', () => {
    const facts = extractFacts([
      s('Human body temperature stays close to 37 °C in healthy adults.', 0),
      s('Robert Hooke first described cells in 1665 using a microscope.', 1),
      s('The main types of nutrient include carbohydrates, proteins and fats.', 2),
      s('Gametes are sex cells, such as sperm and egg cells, and they carry half the chromosomes.', 4),
      s('Most animal cells are between 10 and 30 micrometres across.', 5),
      s('When it rains, the soil gets wet, and the plants grow well afterwards because of it.', 3),
    ]);
    expect(facts.map((f) => [f.kind, f.key])).toEqual([
      ['number', '37 °C'],
      ['date', '1665'],
      ['list', 'The main types of nutrient include'],
      ['number', '10 and 30 micrometres'],
    ]);
    expect(facts[2].items).toEqual(['carbohydrates', 'proteins', 'fats']);
  });
});

describe('practice tests', () => {
  const view = buildView(
    analyze({ projectId: 'p', name: 'x', createdAt: '', docs: [{ extracted: doc, meta: { id: doc.docId, name: doc.name, pages: doc.pageCount, addedAt: '', hash: 'x', scanned: false, ocr: false } }] }),
  );
  it('writes a mixed test whose own answers are right', () => {
    const qs = buildTest(view, 20, null);
    expect(qs.length).toBe(20);
    expect(new Set(qs.map((q) => q.kind)).size).toBe(3);
    expect(new Set(qs.map((q) => q.id)).size).toBe(20);
    for (const q of qs) {
      expect(isCorrect(q, q.answer)).toBe(true);
      if (q.kind === 'choice') expect(q.options.some((o) => o.id === q.answer)).toBe(true);
      if (q.kind !== 'truefalse') expect(q.prompt).toContain('_____');
    }
  });
  it('never marks a statement false unless it reverses one the text makes', () => {
    for (const q of buildTest(view, 200, null)) {
      if (q.kind !== 'truefalse' || q.answer === 'true') continue;
      const verb = / is a type of | is part of /;
      const [a, b] = q.prompt.replace('.', '').split(verb);
      expect(q.correction.replace('.', '').split(verb).map((x) => x.toLowerCase())).toEqual([b.toLowerCase(), a.toLowerCase()]);
    }
  });
  it('uses one form of a name', () => {
    expect(['Chromosomes', 'movement of particles', 'types of cell', 'photosynthesis', 'DNA', 'virus'].map(singular)).toEqual(['Chromosome', 'movement of particles', 'type of cell', 'photosynthesis', 'DNA', 'virus']);
  });
  it('forgives plurals and one slip, not a different word', () => {
    expect(isRightAnswer('enzymes', ['enzyme'])).toBe(true);
    expect(isRightAnswer('photosynthesys', ['photosynthesis'])).toBe(true);
    expect(isRightAnswer('mitosis', ['meiosis'])).toBe(false);
    expect(isRightAnswer('', ['enzyme'])).toBe(false);
  });
});

describe('map lines', () => {
  it('gives each child its own label row on a shared spine', () => {
    const parent = { x: 0, y: 0, width: 100, height: 40 };
    const a = bracket(parent, { x: 212, y: -100, width: 100, height: 40 }, 1);
    const b = bracket(parent, { x: 212, y: 100, width: 100, height: 40 }, 1);
    expect(a.labelX).toBe(b.labelX);
    expect(b.labelY - a.labelY).toBe(200);
  });
  it('keeps only the meaningful links between two concepts', () => {
    expect(mergeTypes([{ type: 'uses' }, { type: 'is_a' }] as const).map((l) => l.type)).toEqual(['is_a']);
  });
});

describe('which concept a search names', () => {
  const view = buildView(
    analyze({ projectId: 'p', name: 'x', createdAt: '', docs: [{ extracted: doc, meta: { id: doc.docId, name: doc.name, pages: doc.pageCount, addedAt: '', hash: 'x', scanned: false, ocr: false } }] }),
  );
  it('finds it by name, other name and plural, and lists longer names apart', () => {
    expect(matchConcepts(view, 'Enzyme').main?.label.toLowerCase()).toBe('enzyme');
    expect(matchConcepts(view, 'enzymes').main?.label.toLowerCase()).toBe('enzyme');
    expect(matchConcepts(view, 'ATP').main?.definitions[0]?.text).toContain('carries energy');
    expect(matchConcepts(view, 'respiration').containing.map((c) => c.label.toLowerCase())).toContain('aerobic respiration');
    expect(matchConcepts(view, 'useful characteristics of a').main).toBeNull();
  });
});
