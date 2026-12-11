/** Text-based exports: Markdown, Obsidian vault, OPML, Anki, CSV, JSONL and triples. */
import { strToU8, zipSync } from 'fflate';
import { buildMindTree, buildView, conceptLabel, type MindNode } from '../engine/graph/view';
import { RELATION_LABELS, type Project } from '../engine/types';
import { getFigures } from '../storage/db';
import { buildTables, type Cell } from './tables';

const docNamer = (p: Project) => {
  const m = new Map(p.docs.map((d) => [d.id, d.name.replace(/\.pdf$/i, '')]));
  return (id: string) => m.get(id) ?? id;
};

function csvCell(v: Cell) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: string[], rows: Cell[][]) {
  return '﻿' + [columns, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function csvZip(project: Project, includeText: boolean): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  for (const t of buildTables(project, { includeText })) files[`${t.name}.csv`] = strToU8(toCsv(t.columns, t.rows));
  return zipSync(files);
}

export function markdown(project: Project): string {
  const view = buildView(project);
  const tree = buildMindTree(view, project.name);
  const doc = docNamer(project);
  const out: string[] = [`# ${project.name}`, '', `${view.concepts.length} concepts from ${project.docs.map((d) => d.name).join(', ')}.`, ''];
  const walk = (n: MindNode, depth: number) => {
    const c = n.conceptId ? view.conceptById.get(n.conceptId) : undefined;
    if (n.kind === 'topic') {
      out.push(`## ${n.label}`, '');
    } else {
      out.push(`${'  '.repeat(Math.max(0, depth - 2))}- **${n.label}**${c?.aliases.length ? ` (${c.aliases.join(', ')})` : ''}`);
    }
    if (c?.definitions[0]) {
      const d = c.definitions[0];
      const pad = n.kind === 'topic' ? '' : '  '.repeat(Math.max(0, depth - 2)) + '  ';
      out.push(`${pad}${n.kind === 'topic' ? '> ' : ''}${d.text} *(${doc(d.docId)}, p. ${d.page})*`);
    }
    if (n.kind === 'topic') out.push('');
    n.children.forEach((ch) => walk(ch, depth + 1));
    if (n.kind === 'topic') out.push('');
  };
  tree.root.children.forEach((t) => walk(t, 1));

  out.push('## Glossary', '');
  for (const c of [...view.concepts].filter((c) => c.definitions.length).sort((a, b) => a.label.localeCompare(b.label))) {
    const d = c.definitions[0];
    out.push(`**${conceptLabel(c)}**: ${d.text} *(${doc(d.docId)}, p. ${d.page})*`, '');
  }
  out.push('## Key points', '');
  for (const k of project.keySentences.filter((k) => k.score >= 0.55)) out.push(`- ${k.sentence} *(${doc(k.docId)}, p. ${k.page})*`);
  return out.join('\n') + '\n';
}

function safeFile(name: string) {
  return name.replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Untitled';
}

export async function obsidianVault(project: Project): Promise<Uint8Array> {
  const view = buildView(project);
  const doc = docNamer(project);
  const files: Record<string, Uint8Array> = {};
  const fileOf = new Map(view.concepts.map((c) => [c.id, safeFile(conceptLabel(c))]));
  const folder = safeFile(project.name);
  // Figures go in their own folder and are embedded in the notes of the concepts they show.
  const images = new Map((await getFigures(project.id)).map((r) => [r.id.split(':')[1], r.data]));
  const figureFile = new Map<string, string>();
  for (const f of project.figures ?? []) {
    const blob = images.get(f.id);
    if (!blob) continue;
    const name = `${safeFile(f.label ?? (f.kind === 'drawing' ? 'Diagram' : 'Picture'))} p${f.page} ${f.id.slice(1, 6)}.png`;
    figureFile.set(f.id, name);
    files[`${folder}/Figures/${name}`] = new Uint8Array(await blob.arrayBuffer());
  }
  for (const c of view.concepts) {
    const topic = view.topicById.get(c.topicId);
    const lines = [
      '---',
      `aliases: [${c.aliases.map((a) => JSON.stringify(a)).join(', ')}]`,
      `topic: ${JSON.stringify(topic?.name ?? '')}`,
      `importance: ${c.score}`,
      `tags: [distill]`,
      '---',
      '',
      `# ${conceptLabel(c)}`,
      '',
    ];
    if (c.definitions.length) {
      for (const d of c.definitions) lines.push(`> ${d.text}`, `> — ${doc(d.docId)}, p. ${d.page}`, '');
    }
    const rels = view.byConcept.get(c.id) ?? [];
    if (rels.length) {
      lines.push('## Connections', '');
      for (const r of rels) {
        const out = r.from === c.id;
        const other = out ? r.to : r.from;
        const verb = out ? RELATION_LABELS[r.type].verb : RELATION_LABELS[r.type].inverse;
        lines.push(`- ${verb.charAt(0).toUpperCase() + verb.slice(1)} [[${fileOf.get(other)}]]`);
      }
      lines.push('');
    }
    const figs = (project.figures ?? []).filter((f) => f.conceptIds.includes(c.id) && figureFile.has(f.id));
    if (figs.length) {
      lines.push('## Figures', '');
      for (const f of figs.slice(0, 6)) lines.push(`![[${figureFile.get(f.id)}]]`, `*${[f.label, f.caption].filter(Boolean).join(': ') || 'Figure'}* (${doc(f.docId)}, p. ${f.page})`, '');
    }
    lines.push('## Appears in', '');
    for (const o of c.occurrences) lines.push(`- ${doc(o.docId)}: pages ${o.pages.join(', ')}`);
    if (topic) lines.push('', `Topic: [[${safeFile(topic.name)} (topic)]]`);
    files[`${folder}/Concepts/${fileOf.get(c.id)}.md`] = strToU8(lines.join('\n') + '\n');
  }
  for (const t of view.topics) {
    const lines = [`# ${t.name}`, '', ...t.conceptIds.map((id) => `- [[${fileOf.get(id)}]]`)];
    files[`${folder}/Topics/${safeFile(t.name)} (topic).md`] = strToU8(lines.join('\n') + '\n');
  }
  files[`${folder}/${folder}.md`] = strToU8(markdown(project));
  return zipSync(files);
}

function xml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function opml(project: Project): string {
  const view = buildView(project);
  const tree = buildMindTree(view, project.name);
  const node = (n: MindNode): string => {
    const note = n.definition ? ` _note="${xml(n.definition)}"` : '';
    const kids = n.children.map(node).join('');
    return kids ? `<outline text="${xml(n.label)}"${note}>${kids}</outline>` : `<outline text="${xml(n.label)}"${note}/>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>${xml(project.name)}</title></head><body>${node(tree.root)}</body></opml>\n`;
}

/** Tab-separated, which Anki imports directly (File > Import). */
export function ankiTsv(project: Project): string {
  const doc = docNamer(project);
  const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ');
  const lines = ['#separator:tab', '#html:false', '#tags column:3'];
  for (const c of project.cards) {
    const front = c.kind === 'cloze' ? c.front : `What is ${c.front}?`;
    const back = `${c.back} (${doc(c.source.docId)}, p. ${c.source.page})`;
    lines.push([clean(front), clean(back), `distill ${c.kind}`].join('\t'));
  }
  return lines.join('\n') + '\n';
}

export function chunksJsonl(project: Project): string {
  const doc = docNamer(project);
  return project.chunks.map((c) => JSON.stringify({ id: c.id, source: doc(c.docId), doc_id: c.docId, page: c.page, section: c.section, text: c.text })).join('\n') + '\n';
}

export function qaJsonl(project: Project): string {
  const view = buildView(project);
  const doc = docNamer(project);
  const lines: string[] = [];
  for (const c of view.concepts) {
    for (const d of c.definitions) {
      lines.push(JSON.stringify({ question: `What is ${conceptLabel(c)}?`, answer: d.text, concept: conceptLabel(c), source: `${doc(d.docId)} p.${d.page}`, doc_id: d.docId, page: d.page }));
    }
  }
  return lines.join('\n') + '\n';
}

export function triplesCsv(project: Project): string {
  const view = buildView(project);
  const doc = docNamer(project);
  const label = (id: string) => conceptLabel(view.conceptById.get(id)!);
  return toCsv(
    ['subject', 'predicate', 'object', 'weight', 'evidence', 'source', 'page'],
    view.relations.map((r) => [label(r.from), r.type, label(r.to), r.weight, r.evidence[0]?.sentence ?? '', r.evidence[0] ? doc(r.evidence[0].docId) : '', r.evidence[0]?.page ?? null]),
  );
}
