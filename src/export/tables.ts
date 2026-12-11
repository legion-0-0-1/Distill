/**
 * The portable database: one table per kind of data, linked by stable ids.
 * Shared by the Excel, CSV and Google Sheets exports.
 */
import { buildDiagrams } from '../engine/graph/diagrams';
import { buildView, conceptLabel } from '../engine/graph/view';
import { RELATION_LABELS, SCHEMA_VERSION, type Project } from '../engine/types';

export type Cell = string | number | boolean | null;
export interface Table {
  name: string;
  columns: string[];
  widths?: number[];
  rows: Cell[][];
}

export interface TableOptions {
  /** Include full text chunks from the sources (off by default for copyright reasons). */
  includeText: boolean;
}

export function buildTables(project: Project, opts: TableOptions): Table[] {
  const view = buildView(project);
  const docName = new Map(project.docs.map((d) => [d.id, d.name]));
  const label = (id: string) => {
    const c = view.conceptById.get(id);
    return c ? conceptLabel(c) : '';
  };

  const tables: Table[] = [
    {
      name: 'Documents',
      columns: ['doc_id', 'title', 'filename', 'pages', 'added_at', 'file_hash', 'scanned', 'ocr'],
      widths: [16, 40, 40, 8, 22, 20, 9, 7],
      rows: project.docs.map((d) => [d.id, d.name.replace(/\.pdf$/i, ''), d.name, d.pages, d.addedAt, d.hash, d.scanned, !!d.ocr]),
    },
    {
      name: 'Concepts',
      columns: ['concept_id', 'label', 'aliases', 'topic_id', 'topic', 'importance', 'main_definition', 'mention_count', 'pages', 'starred'],
      widths: [16, 28, 24, 16, 24, 11, 80, 14, 40, 8],
      rows: view.concepts.map((c) => [
        c.id,
        conceptLabel(c),
        c.aliases.join('; '),
        c.topicId,
        view.topicById.get(c.topicId)?.name ?? '',
        c.score,
        c.definitions[0]?.text ?? '',
        c.mentionCount,
        c.occurrences.map((o) => `${docName.get(o.docId) ?? o.docId}: ${o.pages.join(', ')}`).join(' | '),
        !!c.starred,
      ]),
    },
    {
      name: 'Definitions',
      columns: ['def_id', 'concept_id', 'term', 'definition', 'doc_id', 'source', 'page', 'pattern', 'confidence'],
      widths: [16, 16, 26, 80, 16, 30, 7, 14, 11],
      rows: view.concepts.flatMap((c) =>
        c.definitions.map((d) => [d.id, c.id, conceptLabel(c), d.text, d.docId, docName.get(d.docId) ?? '', d.page, d.pattern, d.confidence]),
      ),
    },
    {
      name: 'Relations',
      columns: ['relation_id', 'from_id', 'from_label', 'type', 'type_label', 'to_id', 'to_label', 'weight', 'evidence_sentence', 'doc_id', 'page', 'user_added'],
      widths: [16, 16, 26, 11, 16, 16, 26, 8, 80, 16, 7, 11],
      rows: view.relations.map((r) => [
        r.id,
        r.from,
        label(r.from),
        r.type,
        RELATION_LABELS[r.type].verb,
        r.to,
        label(r.to),
        r.weight,
        r.evidence[0]?.sentence ?? '',
        r.evidence[0]?.docId ?? '',
        r.evidence[0]?.page ?? null,
        !!r.userAdded,
      ]),
    },
    {
      name: 'Topics',
      columns: ['topic_id', 'name', 'size', 'top_concepts'],
      widths: [16, 30, 8, 80],
      rows: view.topics.map((t) => [t.id, t.name, t.conceptIds.length, t.conceptIds.slice(0, 8).map(label).join('; ')]),
    },
    {
      name: 'KeySentences',
      columns: ['id', 'doc_id', 'source', 'page', 'section', 'text', 'score'],
      widths: [16, 16, 30, 7, 40, 90, 8],
      rows: project.keySentences.map((k) => [k.id, k.docId, docName.get(k.docId) ?? '', k.page, k.section.join(' > '), k.sentence, k.score]),
    },
    {
      name: 'Flashcards',
      columns: ['card_id', 'concept_id', 'type', 'front', 'back', 'doc_id', 'page', 'due', 'stability', 'difficulty', 'reps', 'lapses', 'state'],
      widths: [16, 16, 11, 50, 70, 16, 7, 22, 10, 10, 6, 7, 6],
      rows: project.cards.map((c) => [c.id, c.conceptId ?? '', c.kind, c.front, c.back, c.source.docId, c.source.page, c.due, c.stability, c.difficulty, c.reps, c.lapses, c.state]),
    },
  ];
  const figures = project.figures ?? [];
  if (figures.length) {
    tables.push({
      name: 'Figures',
      columns: ['figure_id', 'doc_id', 'source', 'page', 'kind', 'label', 'caption', 'labels_inside', 'concept_ids', 'concepts', 'x', 'y', 'width_pt', 'height_pt'],
      widths: [16, 16, 30, 7, 9, 14, 70, 50, 40, 50, 7, 7, 9, 9],
      rows: figures.map((f) => [
        f.id,
        f.docId,
        docName.get(f.docId) ?? '',
        f.page,
        f.kind,
        f.label ?? '',
        f.caption ?? '',
        f.inner,
        f.conceptIds.join(' '),
        f.conceptIds.map(label).filter(Boolean).join('; '),
        Math.round(f.box.x),
        Math.round(f.box.y),
        Math.round(f.box.w),
        Math.round(f.box.h),
      ]),
    });
  }
  const diagrams = buildDiagrams(view);
  if (diagrams.length) {
    tables.push({
      name: 'Diagrams',
      columns: ['diagram_id', 'kind', 'title', 'summary', 'concept_ids', 'concepts'],
      widths: [30, 10, 40, 60, 40, 60],
      rows: diagrams.map((d) => [d.id, d.kind, d.title, d.summary, d.conceptIds.join(' '), d.conceptIds.map(label).filter(Boolean).join('; ')]),
    });
  }
  if (opts.includeText) {
    tables.splice(1, 0, {
      name: 'Chunks',
      columns: ['chunk_id', 'doc_id', 'source', 'page', 'section_path', 'text'],
      widths: [16, 16, 30, 7, 40, 100],
      rows: project.chunks.map((c) => [c.id, c.docId, docName.get(c.docId) ?? '', c.page, c.section, c.text]),
    });
  }
  tables.push({
    name: 'Meta',
    columns: ['key', 'value'],
    widths: [20, 60],
    rows: [
      ['schema_version', SCHEMA_VERSION],
      ['app', 'Distill'],
      ['project_id', project.id],
      ['project_name', project.name],
      ['exported_at', new Date().toISOString()],
      ['includes_full_text', opts.includeText],
    ],
  });
  return tables;
}
