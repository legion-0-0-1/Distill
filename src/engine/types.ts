/** Core data model. Everything Distill knows about a project lives in `Project`. */

export const SCHEMA_VERSION = 1;

/** One positioned line of text, as rebuilt from the PDF's text fragments. */
export interface Line {
  text: string;
  page: number; // 1-based
  x: number;
  y: number; // distance from top of page, in PDF units
  size: number; // font size
  bold: boolean;
  /** Text of the leading bold run, if the line starts in bold. */
  boldLead?: string;
}

export interface ExtractedDoc {
  docId: string;
  name: string;
  pageCount: number;
  lines: Line[];
  /** Pages whose text layer is empty (likely scanned). */
  emptyPages: number[];
  outline: { title: string; level: number }[];
  /** Figures found on the pages (the images themselves are stored separately). */
  figures?: FigureMeta[];
}

/** A box on a page, in PDF points from the top-left corner. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A picture or drawn diagram found in a PDF. */
export interface FigureMeta {
  id: string;
  docId: string;
  page: number;
  box: Box;
  /** 'image' for embedded pictures, 'drawing' for diagrams drawn with lines and shapes. */
  kind: 'image' | 'drawing';
  /** "Figure 2.3", when the caption numbers it. */
  label?: string;
  caption?: string;
  /** Text printed inside the figure (diagram labels). */
  inner: string;
  /** The paragraph text just above and below the figure. */
  context: string;
  /** Pixel size of the stored image. */
  width: number;
  height: number;
}

export interface Figure extends FigureMeta {
  /** Concepts the figure shows, most relevant first. */
  conceptIds: string[];
}

export type BlockKind = 'heading' | 'para';

export interface Block {
  kind: BlockKind;
  level: number; // heading level (1 = top), 0 for paragraphs
  text: string;
  page: number;
  docId: string;
  section: string[]; // heading path
  boldLead?: string;
}

export interface Sentence {
  id: string;
  docId: string;
  page: number;
  section: string[];
  text: string;
  /** Index of the sentence within its document. */
  index: number;
}

export interface Source {
  docId: string;
  page: number;
  sentence: string;
}

export type RelationType = 'is_a' | 'part_of' | 'causes' | 'needs' | 'contrasts' | 'uses' | 'related';

export interface Definition extends Source {
  id: string;
  text: string;
  /** Which rule found it, e.g. "refers to". */
  pattern: string;
  confidence: number;
}

export interface Concept {
  id: string;
  label: string;
  aliases: string[];
  definitions: Definition[];
  /** A sample of sentences that mention the concept (capped). */
  mentions: Source[];
  mentionCount: number;
  /** Every page, per document, where the concept appears. */
  occurrences: { docId: string; pages: number[] }[];
  score: number; // importance 0..1
  topicId: string;
  starred?: boolean;
  /** Set when the person added or renamed it by hand. */
  edited?: boolean;
}

export interface Relation {
  id: string;
  from: string;
  to: string;
  type: RelationType;
  evidence: Source[];
  weight: number;
  userAdded?: boolean;
}

export interface Topic {
  id: string;
  name: string;
  conceptIds: string[];
  color: number; // index into the topic palette
}

export interface KeySentence extends Source {
  id: string;
  section: string[];
  score: number;
}

export interface Chunk {
  id: string;
  docId: string;
  page: number;
  section: string;
  text: string;
}

export interface DocMeta {
  id: string;
  name: string;
  pages: number;
  addedAt: string;
  hash: string;
  scanned: boolean;
  ocr?: boolean;
}

export interface Card {
  id: string;
  conceptId?: string;
  kind: 'definition' | 'cloze' | 'list';
  front: string;
  back: string;
  source: Source;
  // FSRS scheduling state
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: number;
  lastReview?: string;
}

/** Manual changes, kept apart so re-analysis never wipes them. */
export interface Edits {
  hiddenConcepts: string[];
  hiddenRelations: string[];
  addedRelations: Relation[];
  renamedConcepts: Record<string, string>;
  renamedTopics: Record<string, string>;
  starred: string[];
}

export interface Project {
  version: typeof SCHEMA_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  docs: DocMeta[];
  concepts: Concept[];
  relations: Relation[];
  topics: Topic[];
  keySentences: KeySentence[];
  chunks: Chunk[];
  cards: Card[];
  edits: Edits;
  stats: { sentences: number; words: number };
  /** Figures taken from the PDFs, linked to concepts. Missing in projects made before figures existed. */
  figures?: Figure[];
  /** Google Sheets sync target, when the person has connected one. */
  sync?: { spreadsheetId: string; url: string; syncedAt: string };
}

export const RELATION_LABELS: Record<RelationType, { label: string; verb: string; inverse: string }> = {
  is_a: { label: 'Is a type of', verb: 'is a type of', inverse: 'has type' },
  part_of: { label: 'Is part of', verb: 'is part of', inverse: 'includes' },
  causes: { label: 'Leads to', verb: 'leads to', inverse: 'results from' },
  needs: { label: 'Needs', verb: 'needs', inverse: 'is needed by' },
  contrasts: { label: 'Contrasts with', verb: 'contrasts with', inverse: 'contrasts with' },
  uses: { label: 'Defined using', verb: 'is defined using', inverse: 'helps define' },
  related: { label: 'Related', verb: 'appears with', inverse: 'appears with' },
};

export function emptyEdits(): Edits {
  return {
    hiddenConcepts: [],
    hiddenRelations: [],
    addedRelations: [],
    renamedConcepts: {},
    renamedTopics: {},
    starred: [],
  };
}
