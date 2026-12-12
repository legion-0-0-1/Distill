# Distill

Turn textbooks and notes (PDF) into one connected mind map, a cited glossary, exact search, key points,
flashcards, practice tests and a printable revision sheet.
Everything runs in the browser with plain code: no AI model, no server, nothing uploaded.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:4321 for the landing page, or http://localhost:4321/app for the app
(`/app?sample=1` loads the built-in sample chapter).

```powershell
npm test          # engine tests
npm run build     # type-check, then build the static site into dist/
```

> This PC's Windows app-control policy blocks Astro's native compiler binary, so the project also
> lists `@astrojs/compiler-binding-wasm32-wasi` (the WebAssembly build of the same compiler) as an
> optional dependency. npm skips it on normal machines and build servers. On this PC, install with
> `npm install --force` so it is included.

## Deploy for free

The build is a folder of static files (`dist/`), so any static host works with no server and no card.

- **Vercel (Hobby):** import the repo, framework "Astro", build `npm run build`, output `dist`.
  Hobby is for personal, non-commercial use.
- **Cloudflare Pages (Free):** same settings. Use this once Distill earns money.
- **Netlify (Free):** same settings; allows commercial use within its free credits.

Optional Google Sheets sync: copy `.env.example` to `.env`, add a Google OAuth client ID
(see the comments in the file), and add the same variable in your host's settings.

## How it works

| Stage | Where | What it does |
|---|---|---|
| Read | `src/engine/extract/pdf.ts` | pdf.js text with font size and bold; two-column detection |
| Layout | `src/engine/extract/layout.ts` | removes running headers and page numbers; finds headings and paragraphs |
| Scanned pages | `src/engine/extract/ocr.ts` | Tesseract.js, only when switched on |
| Language | `src/engine/nlp/` | sentence splitting, lemmas, definition patterns, abbreviations, key terms, relation cues, TextRank |
| Knowledge base | `src/engine/analyze.ts` | merges concepts across PDFs, links them, PageRank importance, Louvain topics, flashcards |
| Search and facts | `src/engine/corpus.ts`, `lookup.ts` | exact phrase search over the full text; formulas, numbers, dates and lists |
| Practice tests | `src/engine/practice.ts` | questions from definitions and links; false statements only ever reverse a stated link |
| Views | `src/app/` | React: mind map (React Flow), network (canvas), diagrams, glossary, key points, study (FSRS), sources, search |
| Storage | `src/storage/db.ts` | IndexedDB in the browser |
| Exports | `src/export/` | .distill, standalone HTML map, revision sheet, PNG/SVG, OPML, Markdown, Obsidian, Anki, XLSX/CSV, JSONL, triples, Google Sheets |

The analysis runs in a Web Worker (`src/engine/worker.ts`) so the page stays responsive.
