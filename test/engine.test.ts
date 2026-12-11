import { describe, expect, it } from 'vitest';
import { analyze } from '../src/engine/analyze';
import { findAcronyms, findDefinitions } from '../src/engine/nlp/definitions';
import { splitSentences } from '../src/engine/nlp/text';
import type { ExtractedDoc, Line } from '../src/engine/types';

/** Builds an ExtractedDoc from simple markdown-ish text: "# " headings, blank-line paragraphs. */
function docFrom(text: string, docId = 'doc1'): ExtractedDoc {
  const lines: Line[] = [];
  let y = 60;
  let page = 1;
  for (const raw of text.trim().split('\n')) {
    const t = raw.trim();
    if (!t) {
      y += 14;
      continue;
    }
    const h = t.match(/^(#+)\s+(.*)$/);
    const bold = t.match(/^\*\*(.+?)\*\*\s*(.*)$/);
    if (h) lines.push({ text: h[2], page, x: 72, y, size: 20 - h[1].length * 3, bold: true });
    else if (bold) lines.push({ text: `${bold[1]} ${bold[2]}`, page, x: 72, y, size: 10, bold: false, boldLead: bold[1] });
    else lines.push({ text: t, page, x: 72, y, size: 10, bold: false });
    y += 12;
    if (y > 740) {
      y = 60;
      page++;
    }
  }
  return { docId, name: 'Biology.pdf', pageCount: page, lines, emptyPages: [], outline: [] };
}

const BIO = `
# Cell Biology
## The cell membrane
The cell membrane is a thin layer that surrounds the cell and controls what enters and leaves.
The cell membrane consists of a phospholipid bilayer and membrane proteins.
Diffusion is the movement of particles from an area of high concentration to an area of low concentration.
Osmosis is a type of diffusion that involves water moving across a partially permeable membrane.
Osmosis requires a partially permeable membrane. Diffusion does not require energy.
Active transport is the movement of particles against a concentration gradient using energy from respiration.
Unlike diffusion, active transport requires energy.

## Energy in cells
Respiration is defined as the process that releases energy from glucose in every living cell.
Aerobic respiration requires oxygen. Anaerobic respiration produces lactic acid in muscles.
Types of respiration include aerobic respiration and anaerobic respiration.
Adenosine triphosphate (ATP) is the molecule that stores energy for the cell.
Respiration produces ATP. Active transport uses ATP from respiration.
Mitochondria are organelles where aerobic respiration takes place.
The mitochondrion is part of the cell. Glucose is broken down during respiration to release energy.

## Photosynthesis
Photosynthesis refers to the process by which green plants make glucose using light energy.
Chlorophyll is a green pigment found in chloroplasts that absorbs light energy.
Chloroplasts are organelles such as mitochondria that contain their own DNA.
Photosynthesis requires carbon dioxide, water and light energy.
The process in which plants lose water vapour through their leaves is called transpiration.
**Stomata:** small pores on the underside of a leaf that allow gases to diffuse in and out.
Photosynthesis produces glucose and oxygen. Respiration and photosynthesis are linked because glucose made in photosynthesis is used in respiration.
`;

describe('sentence splitting', () => {
  it('keeps abbreviations and decimals together', () => {
    const s = splitSentences('Enzymes, e.g. amylase, speed up reactions. See Fig. 3 for details. The pH was 7.4 at the start. Dr. Smith agreed.');
    expect(s).toEqual(['Enzymes, e.g. amylase, speed up reactions.', 'See Fig. 3 for details.', 'The pH was 7.4 at the start.', 'Dr. Smith agreed.']);
  });
});

describe('definitions', () => {
  it('finds common definition patterns', () => {
    expect(findDefinitions('Respiration is defined as the process that releases energy.')[0]).toMatchObject({ term: 'Respiration', pattern: 'defined as' });
    expect(findDefinitions('Photosynthesis refers to the process by which plants make glucose.')[0]).toMatchObject({ term: 'Photosynthesis', pattern: 'refers to' });
    expect(findDefinitions('The process in which plants lose water through leaves is called transpiration.')[0]).toMatchObject({ term: 'transpiration', pattern: 'is called' });
    expect(findDefinitions('This is a very important point to remember.')).toEqual([]);
  });
  it('finds acronyms', () => {
    expect(findAcronyms('Adenosine triphosphate (ATP) stores energy.')).toEqual([{ short: 'ATP', long: 'Adenosine triphosphate' }]);
    expect(findAcronyms('We used the central processing unit (CPU) heavily.')).toEqual([{ short: 'CPU', long: 'central processing unit' }]);
  });
});

describe('analyze', () => {
  const project = analyze({
    projectId: 'p1',
    name: 'Biology',
    createdAt: new Date().toISOString(),
    docs: [{ extracted: docFrom(BIO), meta: { id: 'doc1', name: 'Biology.pdf', pages: 1, addedAt: '', hash: '', scanned: false } }],
  });
  const byLabel = (l: string) => project.concepts.find((c) => c.label.toLowerCase() === l.toLowerCase() || c.aliases.some((a) => a.toLowerCase() === l.toLowerCase()));
  const rel = (a: string, b: string, type: string) => {
    const A = byLabel(a);
    const B = byLabel(b);
    return !!A && !!B && project.relations.some((r) => r.from === A.id && r.to === B.id && r.type === type);
  };

  it('extracts concepts with definitions', () => {
    for (const t of ['diffusion', 'osmosis', 'respiration', 'photosynthesis', 'active transport', 'transpiration', 'stomata']) {
      expect(byLabel(t), t).toBeTruthy();
      expect(byLabel(t)!.definitions.length, t).toBeGreaterThan(0);
    }
  });
  it('merges acronyms', () => {
    const atp = byLabel('ATP');
    expect(atp).toBeTruthy();
  });
  it('finds typed relations', () => {
    expect(rel('osmosis', 'diffusion', 'is_a')).toBe(true);
    expect(rel('aerobic respiration', 'respiration', 'is_a')).toBe(true);
    expect(rel('respiration', 'ATP', 'causes')).toBe(true);
    expect(rel('photosynthesis', 'glucose', 'causes')).toBe(true);
    expect(rel('aerobic respiration', 'oxygen', 'needs')).toBe(true);
    expect(rel('mitochondria', 'organelles', 'is_a')).toBe(true);
    expect(rel('active transport', 'diffusion', 'contrasts')).toBe(true);
  });
  it('groups topics and builds cards', () => {
    expect(project.topics.length).toBeGreaterThan(0);
    expect(project.cards.length).toBeGreaterThan(5);
    expect(project.keySentences.length).toBeGreaterThan(0);
    expect(project.chunks.length).toBeGreaterThan(0);
  });
  it('prints a summary', () => {
    (globalThis as any).__out = ((globalThis as any).__out ?? "") + "\n" + (
      project.concepts.map((c) => `${c.label}${c.aliases.length ? ` (${c.aliases.join(', ')})` : ''} [${c.score}] ${c.definitions.length ? '✓def' : ''}`).join('\n')
    );
    const name = (id: string) => project.concepts.find((c) => c.id === id)?.label;
    (globalThis as any).__out = ((globalThis as any).__out ?? "") + "\n" + (project.relations.filter((r) => r.type !== 'related').map((r) => `${name(r.from)} --${r.type}--> ${name(r.to)}`).join('\n'));
    (globalThis as any).__out = ((globalThis as any).__out ?? "") + "\n" + (project.topics.map((t) => `${t.name}: ${t.conceptIds.map(name).join(', ')}`).join('\n'));
  });
});

import { writeFileSync } from 'node:fs';
import { afterAll } from 'vitest';
afterAll(() => writeFileSync('test/.summary.txt', (globalThis as any).__out ?? ''));
