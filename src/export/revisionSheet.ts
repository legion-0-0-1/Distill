/** A compact printable summary: terms by topic, then formulas, dates and numbers, and the main points. */
import { FACT_KINDS, type Fact, type FactKind } from '../engine/corpus';
import { buildView, conceptLabel } from '../engine/graph/view';
import type { Project } from '../engine/types';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function revisionSheetHtml(project: Project, facts: Fact[]): string {
  const view = buildView(project);
  const multi = project.docs.length > 1;
  const names = new Map(project.docs.map((d) => [d.id, d.name.replace(/\.pdf$/i, '')]));
  const cite = (s: { docId: string; page: number }) => `<span class="c">${multi ? esc(names.get(s.docId) ?? '') + ', ' : ''}p. ${s.page}</span>`;

  const topics = view.topics
    .map((t) => {
      const terms = t.conceptIds
        .map((id) => view.conceptById.get(id))
        .filter((c): c is NonNullable<typeof c> => !!c?.definitions.length)
        .sort((a, b) => b.score - a.score);
      if (!terms.length) return '';
      return `<section><h2>${esc(t.name)}</h2><dl>${terms
        .map((c) => `<div><dt>${esc(conceptLabel(c))}</dt><dd>${esc(c.definitions[0].text)} ${cite(c.definitions[0])}</dd></div>`)
        .join('')}</dl></section>`;
    })
    .join('');

  const factList = (kind: FactKind) => {
    const rows = facts.filter((f) => f.kind === kind);
    if (kind === 'date') rows.sort((a, b) => a.year! - b.year!);
    if (!rows.length) return '';
    return `<section><h2>${FACT_KINDS[kind]}</h2><ul>${rows
      .slice(0, 60)
      .map((f) => `<li>${kind === 'formula' ? `<b>${esc(f.key)}</b>` : esc(f.sentence)} ${cite(f)}</li>`)
      .join('')}</ul></section>`;
  };

  // The strongest points, back in reading order.
  const points = [...project.keySentences]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(12, Math.min(60, project.docs.reduce((n, d) => n + d.pages, 0))))
    .sort((a, b) => (a.docId === b.docId ? a.page - b.page : a.docId < b.docId ? -1 : 1));

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(project.name)}, revision sheet</title><style>
@page{size:A4;margin:12mm}
*{box-sizing:border-box}
body{margin:0;color:#18263b;font:9pt/1.42 "Atkinson Hyperlegible Next Variable","Atkinson Hyperlegible Next","Atkinson Hyperlegible",system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:17pt;line-height:1.2;margin:0 0 5mm;padding-bottom:2mm;border-bottom:1.5pt solid #18263b}
main{columns:2;column-gap:8mm;column-rule:.5pt solid #d7dde4}
section{margin-bottom:5mm}
h2{font-size:11.5pt;margin:0 0 1.5mm;break-after:avoid}
h2{display:table;padding:0 1.5mm 0 0;background:linear-gradient(#ffe14d,#ffe14d) 0 88%/100% 38% no-repeat}
dl,ul{margin:0;padding:0;list-style:none}
dl>div,li{break-inside:avoid;margin-bottom:1.6mm}
dt{font-weight:700}
dd{margin:0;font-family:"Literata Variable",Literata,Georgia,serif;font-size:8.6pt}
li{font-family:"Literata Variable",Literata,Georgia,serif;font-size:8.6pt;padding-left:3mm;text-indent:-3mm}
li:before{content:"";display:inline-block;width:1mm;height:1mm;border-radius:50%;background:#8a94a3;margin:0 2mm .6mm 0}
.c{font:7.2pt system-ui,sans-serif;color:#5a6576;white-space:nowrap}
</style></head><body><h1>${esc(project.name)}</h1><main>${topics}${factList('formula')}${factList('date')}${factList('number')}${
    points.length ? `<section><h2>Main points</h2><ul>${points.map((k) => `<li>${esc(k.sentence)} ${cite(k)}</li>`).join('')}</ul></section>` : ''
  }</main></body></html>`;
}

/** The app's own @font-face rules, with addresses that still work from another document. */
function fontFaces(): string {
  const out: string[] = [];
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        out.push(rule.cssText.replace(/url\("?([^")]+)"?\)/g, (_, u: string) => `url("${new URL(u, sheet.href ?? document.baseURI).href}")`));
      }
    } catch {
      /* a stylesheet from elsewhere cannot be read */
    }
  }
  return out.join('\n');
}

/** Opens the print window for a page without leaving the app. "Save as PDF" is one of its printers. */
export async function printHtml(html: string): Promise<void> {
  document.getElementById('print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  frame.title = 'Print';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  const loaded = new Promise((r) => frame.addEventListener('load', r, { once: true }));
  frame.srcdoc = html.replace('<style>', () => `<style>${fontFaces()}`);
  document.body.appendChild(frame);
  await loaded;
  const win = frame.contentWindow;
  if (!win) throw new Error('The print window could not be opened.');
  // Layout starts the font downloads; printing before they finish would use the fallback fonts.
  void win.document.body.offsetHeight;
  await win.document.fonts.ready;
  win.focus();
  win.print();
}
