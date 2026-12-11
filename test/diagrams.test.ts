import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { buildDiagrams, gloss } from '../src/engine/graph/diagrams';
import { buildView } from '../src/engine/graph/view';
import { describeFigures } from '../src/engine/extract/figures';
import { SAMPLE_NAME, sampleDoc } from '../src/app/sample';

const doc = sampleDoc();
const project = analyze({
  projectId: 'p1',
  name: SAMPLE_NAME,
  createdAt: new Date(0).toISOString(),
  docs: [{ extracted: doc, meta: { id: doc.docId, name: doc.name, pages: doc.pageCount, addedAt: '', hash: 'x', scanned: false, ocr: false } }],
});

describe('generated diagrams', () => {
  const diagrams = buildDiagrams(buildView(project));
  it('builds several kinds from the sample', () => {
    const kinds = new Set(diagrams.map((d) => d.kind));
    expect(kinds.has('types')).toBe(true);
    expect(kinds.has('process')).toBe(true);
    expect(kinds.has('compare')).toBe(true);
    expect(diagrams.length).toBeGreaterThan(3);
    for (const d of diagrams) expect(d.conceptIds.every((id) => project.concepts.some((c) => c.id === id))).toBe(true);
  });
  it('shortens definitions for boxes', () => {
    const c = project.concepts.find((x) => x.label.toLowerCase() === 'amylase')!;
    expect(gloss(c)).toBe('An enzyme that breaks down starch into sugars');
  });
});

describe('figure captions', () => {
  it('reads the caption under a figure and the labels inside it', () => {
    const lines = [
      { text: 'The cell is the basic unit of life.', page: 1, x: 72, y: 100, size: 10, bold: false },
      { text: 'Figure 2.3 A plant cell, showing the chloroplasts', page: 1, x: 80, y: 420, size: 9, bold: false },
      { text: 'and the cell wall.', page: 1, x: 80, y: 431, size: 9, bold: false },
      { text: 'Plant cells also have a vacuole.', page: 1, x: 72, y: 470, size: 10, bold: false },
    ];
    const text = [{ str: 'Nucleus', x: 150, y: 200, w: 40, h: 8 }];
    const [f] = describeFigures([{ box: { x: 80, y: 120, w: 300, h: 280 }, kind: 'drawing' }], 'd1', 1, lines, text);
    expect(f.label).toBe('Figure 2.3');
    expect(f.caption).toBe('A plant cell, showing the chloroplasts and the cell wall.');
    expect(f.inner).toBe('Nucleus');
    expect(f.context).toContain('basic unit of life');
  });
});
