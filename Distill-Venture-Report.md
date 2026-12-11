# Distill: Venture Report

**Turn any stack of PDFs into a connected mind map, glossary and study kit, with no AI and nothing uploaded.**

Written 11 Dec 2026, revised the same day. Prices and free-tier limits change, so re-check the linked sources before you sign up.

> **Ground rule: $0 forever. No paid plan, ever.** Every service below is on its free tier. The only money that ever moves is a percentage taken out of a sale after a customer pays you. You never pay anything upfront or monthly.

---

## 1. What you're building

Distill is a **TypeScript web app that runs entirely in the browser**. A user drops in one or more PDFs (textbooks, lecture notes, papers). Distill reads them with ordinary code and builds one **knowledge base across all of them**:

- **Concepts:** every defined term and important key term. Each one carries its definition(s) and a list of every page in every book where it appears.
- **Relations:** "is a", "part of", "causes", "needs", "contrasts with", "uses", "related", all found from sentence patterns.
- **Topics:** groups of tightly connected concepts, found and named automatically.

From that, the user gets a **detailed mind map built around concepts, not chapters**, a full network view, a glossary, key points, flashcards and quizzes. They can **save the whole project as one file** and reopen it instantly, or export it.

Everything can also go into a **spreadsheet database**: an Excel file, or a live Google Sheet in the user's own Drive. It's structured so the data is ready to feed an AI later (see §3b).

Because no AI writes anything, **every item is a real sentence from the user's own book, with a page number.** Distill cannot invent facts. That is the selling point against AI tools, not a limitation.

Because nothing runs on a server, **each user costs you close to $0**. AI study tools pay for every page they process; you don't. That's what makes it a realistic passive-income product.

---

## 2. Full stack (TypeScript)

### App and site

| Layer | Choice | Why this one |
|---|---|---|
| Language | **TypeScript (strict mode)** | What you asked for. The knowledge-base data model is complex enough that types prevent real bugs. |
| Site framework | **Astro 5** | The landing, pricing and blog pages ship as plain HTML, so Google indexes them (free marketing). The app itself is a single React "island" that runs only in the browser. Builds to static files, so it deploys to Vercel or Cloudflare Pages with no changes. |
| App UI | **React 19** | Biggest ecosystem for the graph and mind-map libraries below. |
| Styling | **Tailwind CSS v4 + shadcn/ui** (built on Radix) | Fast to build with, accessible components, dark mode is easy, and the components are free to copy. |
| App state | **Zustand** | Small and simple; fits one large knowledge-base object. |
| Background work | **Web Workers + Comlink** | Parsing a 600-page book without freezing the page. Comlink makes calling a worker look like calling a normal function. |
| Build tool | **Vite** (built into Astro) | Handles workers and WebAssembly (needed for pdf.js and Tesseract) cleanly. |

### Processing engine (all rule-based or classic algorithms, no AI models)

| Job | Choice | Notes |
|---|---|---|
| Read PDFs: text, font size, bold, position | **pdfjs-dist** (Mozilla, Apache-2.0) | The same engine as Firefox's PDF viewer. |
| Scanned PDFs (OCR) | **tesseract.js** (Apache-2.0) | Loaded only when a PDF has no text layer, so normal users never download it. |
| Sentences, parts of speech, noun phrases | **compromise** (MIT) | Hand-written grammar rules, not a trained model. Used to find "noun phrase + is defined as…" and similar patterns. |
| Merge word forms ("enzymes" and "enzyme") | **stemmer** (Porter2) + own lemmatizing rules | So the same concept from two books becomes one node. |
| Stopwords (words like "the" and "and") | **stopwords-iso** | Also gives you other languages later. |
| Key terms | **Own TypeScript code for TF-IDF and YAKE** (about 300 lines) | There's no good JS YAKE library, and owning this code is part of what makes the product yours. |
| Key sentences | **Own TextRank** implementation | Run per section, and across books. |
| Graph data and algorithms | **graphology** + **graphology-communities-louvain** + **graphology-metrics** | PageRank to rank concept importance, Louvain to find topics. |
| Search across all PDFs | **MiniSearch** | Full-text search that runs in the browser. |

### Visualization

| View | Choice | Why |
|---|---|---|
| Concept mind map (editable, with definitions on nodes) | **React Flow (@xyflow/react, MIT)** + **elkjs** for automatic layout | Nodes are real React components, so a node can show its definition, page links and a collapse button. ELK arranges hundreds of nodes into a readable tree or radial layout. |
| Full network ("how everything connects") | **Sigma.js** (WebGL, MIT) | Handles thousands of nodes smoothly. It reads graphology data directly, so there's no conversion. |
| PDF viewer with highlights | **pdfjs-dist viewer** | Click a definition and it jumps to the page with the sentence highlighted. |

### Saving, exporting and studying

| Feature | Choice |
|---|---|
| Autosave and library | **Dexie** (IndexedDB wrapper) |
| `.distill` project file | **fflate**: a zip of the knowledge base as JSON, with the original PDFs optional |
| Save to a folder on disk (Chrome/Edge) | **File System Access API**, falling back to a normal download in other browsers |
| Standalone HTML mind map (opens offline with a double-click) | A small viewer bundle with the user's data inlined into one `.html` file |
| PNG / SVG / PDF images | **html-to-image**, plus the browser's print-to-PDF |
| Markdown, **Obsidian vault** (one note per concept, linked with `[[wiki links]]`), OPML (XMind), Anki CSV | Own small exporters |
| Spaced repetition | **ts-fsrs** (MIT): the FSRS algorithm, newer and more accurate than Anki's old SM-2 |
| Offline / installable app | **@vite-pwa/astro** |
| **Excel / CSV database export** | **SheetJS** (Apache-2.0). Install it from cdn.sheetjs.com; the npm copy is outdated. |
| **Live Google Sheets sync** | **Google Identity Services** (sign-in in the browser) + **Google Sheets REST API** called with plain `fetch`. Both free, with no server. |
| **AI-ready exports** | Own exporters for **JSONL** (text chunks, Q&A pairs) and **knowledge-graph triples** CSV |

### Tooling, hosting and business

| Need | Choice |
|---|---|
| Code hosting | **GitHub** (free, private repo) |
| Hosting | **Vercel Hobby** (free) while Distill is free, then **Cloudflare Pages** (free) once you charge money. **No paid plan, ever.** See §5; this matters. |
| Large files (OCR language data, about 10 MB+) | Served from the **jsDelivr** free CDN instead of your own host, which keeps your hosting usage tiny |
| Tests | **Vitest** for the engine, **Playwright** for end-to-end; plus a fixed folder of sample PDFs with expected results |
| Lint and format | **Biome** (one tool, fast) |
| Error reports | **Sentry** free developer plan |
| Analytics | **Cloudflare Web Analytics** (free, no cookies, so no cookie banner needed) |
| Payments and license keys | **Dodo Payments** (Merchant of Record, includes license keys). Gumroad is the simpler fallback. |

---

## 3. Architecture

```mermaid
flowchart LR
  A[PDF files] --> B[Web Worker: pdf.js extract<br/>text + font + position]
  B -->|no text layer| B2[tesseract.js OCR]
  B2 --> C
  B --> C[Clean<br/>headers/footers, hyphens, page nos]
  C --> D[Structure<br/>font clustering, numbering, outline]
  D --> E[Sentences + noun phrases<br/>compromise]
  E --> F1[Definitions + acronyms]
  E --> F2[Key terms TF-IDF/YAKE]
  E --> F3[Relations by patterns]
  E --> F4[Key sentences TextRank]
  F1 & F2 & F3 & F4 --> G[(Knowledge base<br/>graphology graph)]
  G --> H[Merge across PDFs<br/>stems, acronyms, aliases]
  H --> I[PageRank + Louvain topics]
  I --> J1[Mind map<br/>React Flow + ELK]
  I --> J2[Network<br/>Sigma.js]
  I --> J3[Glossary / Key points / Search]
  I --> J4[Flashcards + quizzes<br/>ts-fsrs]
  G <--> K[(IndexedDB autosave)]
  G --> L[.distill file / HTML / PNG / MD / Obsidian / OPML / Anki]
  G --> S1[Excel .xlsx / CSV database]
  G <-->|optional, user's own Drive| S2[(Google Sheet<br/>live sync)]
  G --> S3[AI-ready JSONL + triples]
```

**How the concept mind map is built (the core feature):**
1. **Find concepts:** defined terms, bold terms, and high-scoring key terms. Each has its definitions plus a source (book and page) for every mention.
2. **Merge them:** across all PDFs, by stem, acronym ("CPU" = "Central Processing Unit") and close spelling.
3. **Find relations:** from sentence patterns ("X is a type of Y", "X consists of Y", "X causes Y"…). Each link stores the **sentence that proves it**, so you can click a line and see why it exists.
4. **Rank:** PageRank gives each concept an importance score.
5. **Group into topics:** Louvain clusters the concepts, and each cluster is named after its top concept.
6. **Lay out:** subject → topics → concepts, with children placed by "is a" and "part of" links. Links between distant branches are drawn as dashed lines.
7. **Let the user fix it:** delete or add links, rename topics, drag nodes. Edits are saved separately, so re-running analysis on the same books doesn't wipe them.

**Core data model (simplified):**
```ts
type Source   = { docId: string; page: number; sentence: string };
type Concept  = { id: string; label: string; aliases: string[];
                  definitions: Source[]; mentions: Source[];
                  score: number; topicId: string; starred?: boolean };
type Relation = { from: string; to: string;
                  type: 'is_a'|'part_of'|'causes'|'needs'|'contrasts'|'uses'|'related';
                  evidence: Source[]; weight: number; userAdded?: boolean };
type Project  = { version: 1; docs: DocMeta[]; concepts: Concept[];
                  relations: Relation[]; topics: Topic[]; cards: Card[]; edits: Edit[] };
```

**Folder structure:**
```
distill/
├─ src/
│  ├─ pages/            index.astro, pricing.astro, app.astro, blog/…
│  ├─ app/              React app (views, components, store)
│  ├─ engine/           pure TS, no UI, fully unit-tested
│  │  ├─ extract/       pdf.ts, ocr.ts, clean.ts, structure.ts
│  │  ├─ nlp/           sentences.ts, definitions.ts, acronyms.ts, relations.ts
│  │  ├─ rank/          tfidf.ts, yake.ts, textrank.ts
│  │  ├─ graph/         build.ts, merge.ts, cluster.ts, layout.ts
│  │  └─ worker.ts
│  ├─ export/           distill-file.ts, html.ts, markdown.ts, obsidian.ts, opml.ts, anki.ts
│  ├─ study/            fsrs.ts, quiz.ts
│  └─ license/          verify.ts
├─ test/fixtures/       sample PDFs + expected outputs
└─ astro.config.mjs
```

---

## 3b. The spreadsheet database (portable, and ready for a future AI)

Every project can be written out as a **relational spreadsheet**: one tab per kind of data, linked by stable IDs. It works like a small database you can open anywhere and move anywhere.

### Two ways to get it, both free

| | **Excel / CSV export** | **Google Sheets live sync** |
|---|---|---|
| How | Click "Export database" to download `project.xlsx` (or a zip of CSVs) | Click "Connect Google Sheets" and sign in with Google. Distill creates "Distill – *Project name*" in **your own Drive** and keeps it updated. |
| Needs internet | No | Yes |
| Updates | A new file each time | **Updates rows in place:** stable IDs mean a re-sync updates existing rows instead of adding duplicates |
| Opens in | Excel, Google Sheets, LibreOffice, Numbers, Python/pandas, any database tool | Google Sheets, and from there anything |
| Cost | $0 | $0. Google doesn't charge for the Sheets API, and going over the limit is never billed ([limits](https://developers.google.com/sheets/api/limits)) |
| Limits | None that matter | 300 writes/min per app and 60 per user (requests over that just get retried). Distill batches writes, so a full sync is a handful of requests. A spreadsheet holds about 10 million cells. |

**Later, optionally:** a two-way sync where you edit a definition in the sheet, click "Pull from sheet", and Distill updates the map.

### Tabs (the schema)

| Tab | Columns | Why it's useful for an AI later |
|---|---|---|
| **Documents** | doc_id, title, filename, pages, added_at, file_hash | Know which source every fact came from |
| **Chunks** | chunk_id, doc_id, page, section_path, text (about 1,000 characters) | **Ready-made input for retrieval (RAG)**: an AI can search these to answer questions and cite pages |
| **Concepts** | concept_id, label, aliases, topic_id, importance, main_definition, mention_count | Entity list / vocabulary |
| **Definitions** | def_id, concept_id, text, doc_id, page, pattern | **Question-and-answer pairs** for training or evaluating an AI |
| **Relations** | from_id, from_label, type, to_id, to_label, weight, evidence_sentence, doc_id, page, user_added | A **knowledge graph** (subject, relation, object) |
| **Topics** | topic_id, name, size, top_concepts | Subject structure and syllabus |
| **KeySentences** | id, doc_id, page, section, text, score | Summaries |
| **Flashcards** | card_id, concept_id, type, front, back, due, stability, difficulty, reviews | Your learning history, for a future personal tutor |
| **Meta** | schema_version, app_version, exported_at | So future tools know how to read the file |

### Extra AI-ready exports (same data, in the formats AI tools expect)
- `chunks.jsonl`: one text chunk per line, with source and page. This is the standard input for building a RAG chatbot.
- `qa.jsonl`: `{"question": "What is X?", "answer": "<definition>", "source": "Book A p.42"}`. Usable for fine-tuning or for testing an AI.
- `triples.csv`: `subject, predicate, object, source`. Loads straight into graph databases like Neo4j.

### Privacy and copyright
- Sync is **opt-in**, and data goes only to **the user's own Google Drive**, never to you. The promise becomes: *"Your files never leave your device, unless you choose to sync them to your own Drive."*
- The Chunks tab contains book text. That's fine for **personal study and a personal AI**. Training or selling an AI on copyrighted textbooks is a different legal question, so "include full text" is a switch, and it's off by default.

---

## 4. Cost breakdown

| Item | Cost now | Why it's free at this stage |
|---|---|---|
| Every library in §2 | **$0** | Open source (MIT, Apache-2.0 or EPL-2.0) |
| GitHub repo | **$0** | Free private repos |
| Vercel Hobby hosting | **$0** | Free tier. **Personal, non-commercial use only** ([Vercel](https://vercel.com/docs/plans/hobby)) |
| Cloudflare Pages hosting | **$0** | Free tier. Static files are served free and unlimited; 500 builds/month ([CF limits](https://developers.cloudflare.com/pages/platform/limits)) |
| Processing PDFs | **$0** | Happens on the user's own computer. No server, no AI fees. |
| User data storage | **$0** | Saved in the user's browser and their own downloaded files |
| Domain | **$0**: use `distill-xyz.pages.dev` | Not buying one. The free subdomain works fine. |
| Google Cloud project (for Sheets sync) | **$0** | Creating a project and using the Sheets API needs no billing account |
| Google Sheets API | **$0** | "Available at no additional cost". Going over the quota is never billed, the requests are just slowed down. |
| SheetJS (Excel export) | **$0** | Open source, runs in the browser |
| jsDelivr CDN (OCR data files) | **$0** | Free public CDN for open-source packages |
| Sentry error reports | **$0** | Free developer plan |
| Analytics | **$0** | Cloudflare Web Analytics |
| Payments | **$0 until a sale** | Fees are a percentage of each sale, never a monthly cost (see §6) |
| Privacy policy / terms | **$0** | You write them. Simple, because you collect almost no data. |
| **Total, forever** | **$0** | The only money that ever leaves is a cut of each sale, taken by the payment provider *after* the customer pays you |

---

## 5. Staying at $0 forever, and the traps to avoid

**Trap #1: Vercel's free plan doesn't allow commercial use.**
Vercel's Hobby plan is for **personal, non-commercial use only**, and "commercial" covers anything used for financial gain ([fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)). A paid tier, license keys, ads or even a donation button all count. **We're not buying Vercel Pro**, so the plan is:

| Stage | Host | Cost | Notes |
|---|---|---|---|
| Building + free beta (no money involved) | **Vercel Hobby** | $0 | Allowed: personal and non-commercial |
| From the day the pay button goes live | **Cloudflare Pages Free** | $0 | Static files are served **free and unlimited** ([CF limits](https://developers.cloudflare.com/pages/platform/limits)). Cloudflare pitches its Free plan at personal and hobby projects, but doesn't forbid commercial static sites ([plans](https://developers.cloudflare.com/plans/)). Read its terms once before launch. |
| Backup if Cloudflare ever objects | **Netlify Free** | $0 | Netlify **explicitly allows commercial projects** on its free plan ([Netlify](https://www.netlify.com/blog/introducing-netlify-free-plan)). It has a monthly credit cap of 300; if you use it up, the site pauses until next month instead of billing you ([pricing](https://www.netlify.com/pricing/)). |
| ❌ Not GitHub Pages | | | Its rules forbid using it for commercial software or SaaS ([GitHub](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)) |

Distill is just static files, so moving between these hosts is about 15 minutes with zero code changes. That portability is your insurance against any one provider changing its rules.

**Trap #2: anything that bills automatically.** Never add a credit card to Cloudflare, Netlify, Vercel or Google Cloud. With no card on file, the worst case is being paused or slowed down; you can never be charged.

**Trap #3: Google sign-in verification for Sheets sync.** It's free, but there's a hoop to jump through:
- Distill only asks for the **`drive.file`** permission: access to files the app itself creates, nothing else in your Drive. Google classes this as **non-sensitive**, so it only needs **basic verification**. There's no paid security audit, and no 100-user cap, which only applies to unverified apps using sensitive scopes ([Google: minimum scopes](https://support.google.com/cloud/answer/13807380), [unverified apps](https://support.google.com/cloud/answer/7454865)).
- Basic verification wants a homepage, a privacy policy and proof you own the domain. Check whether Google accepts a free `*.pages.dev` address. If it doesn't, the free fallback is to keep the Google app in **"testing" mode**: it works for up to 100 Google accounts you add by hand, which is fine for you and early users. Everyone else uses the **Excel export**, which needs no Google at all.

**Trap #4: payment fees.** These aren't a plan. They're a percentage taken out of each sale after the customer pays (§6). No sale, no fee.

**Trap #5: tax and accounting** once money arrives. If you're in India, talk to a chartered accountant (CA) about GST on software exports (usually zero-rated under a LUT) and income tax. A Merchant of Record handles the **buyer's** VAT and sales tax, but not your own income tax.

Running costs don't grow with users: no server, no database and no AI usage fees. The heaviest files (the OCR language data) load from the free jsDelivr CDN, so even a traffic spike barely touches your host.

---

## 6. Making money

### Pricing model: free tier plus a one-time "Pro" purchase
A one-time price fits Distill well: students hate subscriptions, and you have no ongoing server bill to cover.

| | **Free** | **Pro** (one-time, about $12 / ₹499 in India) |
|---|---|---|
| PDFs per project | 2 | Unlimited |
| Concept mind map + network | ✅ | ✅ |
| Definitions, key points, search | ✅ | ✅ |
| Save/open `.distill` project | ✅ | ✅ |
| Export PNG / Markdown | ✅ (small watermark on PNG) | ✅ no watermark |
| Standalone HTML map, Obsidian vault, OPML, Anki | — | ✅ |
| OCR for scanned PDFs | — | ✅ |
| Flashcards with spaced repetition, quizzes | Basic flashcards | Full spaced repetition + quizzes |
| Edit the map | ✅ | ✅ |
| Excel / CSV database export | ✅ | ✅ |
| Live Google Sheets sync | — | ✅ |
| AI-ready exports (JSONL chunks, Q&A, triples) | — | ✅ |

A generous free tier is your marketing: students share mind maps, and every shared map carries a "Made with Distill" link.

### How money reaches you, without building payments yourself
1. The buy button opens **Dodo Payments** checkout (hosted by them). Dodo is the **Merchant of Record**: it handles cards, UPI, global VAT/GST and refunds. Its pricing page lists license keys as included, with domestic India INR/UPI at **4% + 15¢** and higher rates on international cards. Standard payouts are free, but there's a **$5 fee on payouts under $1,000** ([Dodo pricing](https://dodopayments.com/pricing)). Confirm how India payouts work with them before you launch.
2. Dodo emails the buyer a **license key**.
3. The user pastes the key into Distill, which checks it once using Dodo's license API. If that API blocks browser calls, a tiny free serverless function sits in between. The result is cached locally, so Pro works offline afterwards.
4. Money lands in Dodo, and you withdraw to your bank.

**Fallback:** Gumroad. It's simpler, but it costs about **10% + $0.50 per sale**, according to 2026 third-party guides. It also includes license keys with a verify API ([Gumroad license keys](https://gumroad.com/help/article/76-license-keys)).
**Avoid building on Lemon Squeezy:** Stripe is moving its merchants elsewhere, and reports say that path isn't open to India-based sellers.

### Example math (an illustration, not a forecast)
At $12 per sale minus about 6% fees, you keep roughly $11.25. **100 sales a month is about $1,125 a month**, with hosting costs still at $0.

### Other revenue, later
- **Teacher, coaching-institute and school licenses:** one key covering many seats. This is a real market in India.
- **Pay-what-you-want "supporter" tier** at launch, to validate demand early.
- **Affiliate links** to Anki, Obsidian and XMind guides on the blog (small, but passive).

### Why people would pick Distill over AI tools
AI study tools charge subscriptions or credits; Xmind, for example, rations AI credits per month ([Xmind pricing](https://xmind.com/pricing/education)). They also upload your files to their servers and can invent facts. Your pitch:
> **"Private. Offline. No subscription. Every fact cited to its page — because nothing is made up."**

### Marketing that keeps working (the passive part)
- **SEO blog pages:** "How to make a mind map from a textbook PDF", "Anki cards from PDF without AI", "Obsidian vault from lecture notes"…
- **Shared exports:** every shared HTML map or PNG links back to Distill.
- **Launches:** Product Hunt, Reddit (r/GetStudying, r/Anki, r/ObsidianMD, r/IndianStudents) and short YouTube or Instagram demos (drop a PDF and watch the map appear).

---

## 7. Skills to learn, by priority

**You likely already have these (a web developer's toolkit):** TypeScript, React, Tailwind, Git/GitHub, Vercel deploys, and building landing pages.

**New skills, in the order you'll need them:**

| # | Skill | Why it's needed | Difficulty |
|---|---|---|---|
| 1 | **🔴 PDF layout reconstruction** | pdf.js returns scattered text fragments with coordinates, not paragraphs. You have to rebuild lines, paragraphs, columns and headings from x/y positions and font sizes, and strip headers and footers. **Everything else depends on this being right.** | **Hardest** |
| 2 | **🔴 Rule-based relation extraction and concept merging** | Writing sentence patterns that catch "X is a type of Y" without matching junk, and deciding when two phrases are the same concept. This is the difference between a messy hairball of a map and a clean one. | **Hardest** |
| 3 | Graph algorithms in practice | PageRank, Louvain and choosing ELK layout settings so 300 nodes stay readable. You use libraries; the skill is tuning them. | Medium |
| 4 | Web Workers and performance | Keeping the UI smooth while processing 1,000 pages; streaming progress updates. | Medium |
| 5 | IndexedDB and file formats | Autosave, versioned `.distill` files (so old files still open in new versions), and the File System Access API. | Medium-easy |
| 6 | Classic text ranking (TF-IDF, YAKE, TextRank) | Short algorithms, but you implement them yourself. | Medium-easy |
| 7 | License keys and Merchant of Record setup | Dodo's checkout, webhooks and license API. | Easy |
| 8 | SEO content writing | The passive-income engine. | Easy, but slow to pay off |

**Advice for the two hardest:** build a **test folder of 10 real PDFs** (a textbook, lecture slides exported to PDF, a two-column paper, a scanned chapter, your own notes) and record the expected definitions and headings for each. Every change to the engine gets scored against them. That folder is what turns guesswork into steady improvement.

---

## 8. Timeline

Assumes about **10–12 hours a week** of your time, with me writing most of the code and you testing on real PDFs and steering. Adjust if your hours differ.

| Phase | Weeks | What ships |
|---|---|---|
| **0. Setup** | 1 | Astro + React + TS repo, deploy pipeline to Vercel, test-PDF folder |
| **1. Extraction engine** | 1–3 | Multi-PDF upload, clean text, headings, definitions, acronyms, key terms, key sentences, with page numbers |
| **2. Knowledge graph** | 3–5 | Cross-PDF merging, relations with evidence sentences, PageRank, topics |
| **3. Mind map + network** | 5–7 | Concept mind map with definitions on nodes, network view, editing, search, PDF viewer jump-to-page |
| **4. Save and export** | 7–8 | `.distill` save/open, autosave library, standalone HTML map, PNG/SVG, Markdown, Obsidian, OPML, Anki CSV, **Excel/CSV database**. **→ Free public beta on Vercel (non-commercial)** |
| **4b. Sheets + AI data** | 8–9 | Google Sheets live sync (`drive.file` only), JSONL / Q&A / triples exports, Google basic verification submitted |
| **5. Study + OCR** | 9–11 | Flashcards with FSRS, quizzes, fill-in-the-blank cards, OCR, offline/installable app |
| **6. Monetize** | 11–13 | Pricing page, Dodo checkout and license keys, Pro gating, privacy/terms/refund pages, **move hosting to Cloudflare Pages**. **→ Paid launch** |
| **7. Grow** | ongoing | 2 SEO posts a month, Reddit and Product Hunt launches, institute licenses |

---

## 9. Compliance and review checklist (built in from day one)

- [ ] **Hosting terms:** no payments, ads or donation links while on Vercel Hobby. Move to Cloudflare Pages Free (with Netlify Free as backup) before the pay button goes live. **No credit card on any hosting or Google Cloud account.**
- [ ] **Google sign-in setup:** request only the `drive.file` scope; set up the consent screen with the app name, logo, homepage, privacy policy and authorized domain; submit for basic verification, or stay in testing mode with up to 100 test users.
- [ ] **Google API data policy:** the privacy policy must say what Distill does with Google data (it writes the user's own sheet, and nothing is sent to you). Keep Google sign-in tokens in memory only; don't store them long-term.
- [ ] **Privacy policy:** "Your files never leave your device" (true, and also your best marketing line). List what analytics and Sentry collect.
- [ ] **Terms of service + refund policy + contact page:** Merchants of Record like Dodo review your site and **reject** stores without these.
- [ ] **Open-source license notices:** an "Open-source licenses" page in the app (Apache-2.0 requires attribution). **Never add a GPL or AGPL library** to a closed-source paid app.
- [ ] **Copyright:** Distill processes files the user already owns and redistributes nothing. **Don't** build public sharing of other people's book packs, and say in the terms that users are responsible for what they share.
- [ ] **Name check:** "Distill" is used by other products (for example distill.pub and a web-monitoring app). Check for trademark conflicts before committing to the name; it also goes on the Google consent screen.
- [ ] **No cookie banner needed**, as long as you stick to cookieless analytics and no ad trackers.
- [ ] **Accessibility basics:** keyboard navigation in the mind map, alt text, color contrast (shadcn/Radix covers most of this).
- [ ] **Tax:** talk to a CA once revenue starts (GST on exports under a LUT, income tax, foreign remittance paperwork such as FIRA).

---

## 10. Time you've already committed elsewhere

If you're also building a Shopify freelance business, Distill competes for the same evening hours. **Freelance pays now; Distill pays later and keeps paying.** A fair split is to protect client work first and give Distill a fixed weekly block, so it ships in about 13 weeks instead of stalling at 60% done.

---

### Sources
- Vercel Hobby plan: https://vercel.com/docs/plans/hobby
- Vercel fair use guidelines: https://vercel.com/docs/limits/fair-use-guidelines
- Cloudflare Pages limits: https://developers.cloudflare.com/pages/platform/limits
- Cloudflare Pages overview: https://www.cloudflare.com/en-in/developer-platform/pages/
- Free-tier comparison (third-party, on commercial use): https://developer.puter.com/blog/cloudflare-pages-alternatives/
- Dodo Payments pricing: https://dodopayments.com/pricing
- Lemon Squeezy alternatives for India (third-party): https://gauravtiwari.org/lemon-squeezy-alternatives/
- Gumroad license keys: https://gumroad.com/help/article/76-license-keys
- Gumroad 2026 fees (third-party): https://roo.beehiiv.com/p/gumroad-fees-2026
- Xmind pricing: https://xmind.com/pricing/education
- Cloudflare plans: https://developers.cloudflare.com/plans/
- Netlify free plan (commercial allowed): https://www.netlify.com/blog/introducing-netlify-free-plan
- Netlify pricing: https://www.netlify.com/pricing/
- GitHub Pages limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- Google Sheets API limits: https://developers.google.com/sheets/api/limits
- Google Drive API scopes: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- Google: requesting minimum scopes: https://support.google.com/cloud/answer/13807380
- Google: unverified apps: https://support.google.com/cloud/answer/7454865
