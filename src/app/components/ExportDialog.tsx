import { Check, ExternalLink, LoaderCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { buildCorpus, extractFacts } from '../../engine/corpus';
import { writeDistillFile } from '../../export/distillFile';
import { download, downloadDataUrl, slug } from '../../export/download';
import { ankiTsv, chunksJsonl, csvZip, markdown, obsidianVault, opml, qaJsonl, triplesCsv } from '../../export/formats';
import { printHtml, revisionSheetHtml } from '../../export/revisionSheet';
import { standaloneMapHtml } from '../../export/htmlMap';
import { exportMapImage } from '../../export/image';
import { sheetsAvailable, syncToSheets } from '../../export/sheets';
import { buildTables } from '../../export/tables';
import { writeXlsx } from '../../export/xlsx';
import { getExtracted } from '../../storage/db';
import { useStore } from '../store';
import { Button, Modal } from './ui';

export function ExportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const project = useStore((s) => s.project);
  const { notify, setSync, setView, view } = useStore();
  const [withPdfs, setWithPdfs] = useState(true);
  const [fullText, setFullText] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!project) return null;
  const base = slug(project.name);

  const run = async (key: string, fn: () => Promise<void> | void) => {
    setBusy(key);
    setDone(null);
    try {
      await fn();
      setDone(key);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Export failed.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const image = (fmt: 'png' | 'svg') =>
    run(fmt, async () => {
      if (view !== 'map') {
        setView('map');
        await new Promise((r) => setTimeout(r, 600));
      }
      const url = await exportMapImage(fmt);
      downloadDataUrl(url, `${base}-map.${fmt}`);
    });

  const Row = ({ k, title, desc, action, label = 'Download' }: { k: string; title: string; desc: ReactNode; action: () => void; label?: string }) => (
    <li className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="text-[13px] text-graphite">{desc}</p>
      </div>
      <Button size="sm" onClick={action} disabled={!!busy} className="min-w-[104px]">
        {busy === k ? <LoaderCircle className="h-4 w-4 animate-spin" /> : done === k ? <Check className="h-4 w-4" /> : null}
        {busy === k ? 'Working' : done === k ? 'Done' : label}
      </Button>
    </li>
  );

  const Group = ({ title, children }: { title: string; children: ReactNode }) => (
    <section className="mb-5">
      <h3 className="mb-1 text-xs font-semibold text-pencil">{title}</h3>
      <ul className="divide-y divide-rule border-y border-rule">{children}</ul>
    </section>
  );

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Export" description="Everything is built on your computer. Nothing is uploaded unless you choose Google Sheets." width="max-w-2xl">
      <Group title="Save this project">
        <Row
          k="distill"
          title="Project file (.distill)"
          desc={
            <label className="mt-1 flex items-center gap-2">
              <input type="checkbox" checked={withPdfs} onChange={(e) => setWithPdfs(e.target.checked)} className="accent-ink" />
              Include the original PDFs, so source pages open anywhere
            </label>
          }
          action={() => run('distill', async () => download(await writeDistillFile(project, withPdfs), `${base}.distill`, 'application/zip'))}
        />
      </Group>

      <Group title="Mind map">
        <Row k="html" title="Interactive map (.html)" desc="One file that opens in any browser, offline, with definitions and links." action={() => run('html', () => download(standaloneMapHtml(project), `${base}-map.html`, 'text/html'))} />
        <Row k="png" title="Image (.png)" desc="The map as it is laid out now, at high resolution." action={() => image('png')} />
        <Row k="svg" title="Vector image (.svg)" desc="Scales to any size for printing or slides." action={() => image('svg')} />
        <Row k="opml" title="Outline for XMind and MindNode (.opml)" desc="Topics and concepts as an editable outline." action={() => run('opml', () => download(opml(project), `${base}.opml`, 'text/x-opml'))} />
      </Group>

      <Group title="Notes and study">
        <Row
          k="sheet"
          title="Revision sheet (print or PDF)"
          label="Print"
          desc="Terms by topic, formulas, dates and main points on a few pages. Choose Save as PDF to keep a copy."
          action={() => run('sheet', async () => printHtml(revisionSheetHtml(project, extractFacts(buildCorpus(await getExtracted(project.id))))))}
        />
        <Row k="md" title="Markdown notes (.md)" desc="Topic outline, glossary and key points with page citations." action={() => run('md', () => download(markdown(project), `${base}.md`, 'text/markdown'))} />
        <Row k="obsidian" title="Obsidian vault (.zip)" desc="One note per concept, linked with [[wiki links]], with its figures." action={() => run('obsidian', async () => download(await obsidianVault(project), `${base}-obsidian.zip`, 'application/zip'))} />
        <Row k="anki" title="Anki flashcards (.txt)" desc="Import in Anki with File › Import." action={() => run('anki', () => download(ankiTsv(project), `${base}-anki.txt`, 'text/plain'))} />
      </Group>

      <Group title="Database">
        <li className="py-3">
          <label className="flex items-start gap-2 text-[13px] text-graphite">
            <input type="checkbox" checked={fullText} onChange={(e) => setFullText(e.target.checked)} className="mt-0.5 accent-ink" />
            <span>
              Include the full text of your sources as a Chunks table. Fine for personal study and a personal AI; leave it off if you plan to share the file.
            </span>
          </label>
        </li>
        <Row k="xlsx" title="Excel workbook (.xlsx)" desc="Documents, concepts, definitions, relations, topics, key points and cards, one tab each." action={() => run('xlsx', () => download(writeXlsx(buildTables(project, { includeText: fullText })), `${base}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))} />
        <Row k="csv" title="CSV files (.zip)" desc="The same tables as plain CSV files." action={() => run('csv', () => download(csvZip(project, fullText), `${base}-csv.zip`, 'application/zip'))} />
        {sheetsAvailable() ? (
          <Row
            k="sheets"
            title="Google Sheets"
            label={project.sync ? 'Sync again' : 'Connect'}
            desc={
              project.sync ? (
                <span>
                  Last synced {new Date(project.sync.syncedAt).toLocaleString()}.{' '}
                  <a href={project.sync.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink underline">
                    Open the sheet <ExternalLink className="h-3 w-3" />
                  </a>
                </span>
              ) : (
                'Creates a spreadsheet in your own Google Drive and keeps it updated. Distill can only see files it creates.'
              )
            }
            action={() => run('sheets', async () => setSync(await syncToSheets(project, fullText)))}
          />
        ) : (
          <li className="py-3 text-[13px] text-graphite">Google Sheets sync appears here once this copy of Distill has a Google client ID set up.</li>
        )}
      </Group>

      <Group title="Ready for AI tools">
        <Row k="chunks" title="Text chunks (.jsonl)" desc="Page-cited passages, the standard input for a chatbot that answers from your books." action={() => run('chunks', () => download(chunksJsonl(project), `${base}-chunks.jsonl`, 'application/jsonl'))} />
        <Row k="qa" title="Question and answer pairs (.jsonl)" desc="One pair per definition, for training or testing an AI." action={() => run('qa', () => download(qaJsonl(project), `${base}-qa.jsonl`, 'application/jsonl'))} />
        <Row k="triples" title="Knowledge graph (.csv)" desc="Subject, relation, object rows that load into graph databases." action={() => run('triples', () => download(triplesCsv(project), `${base}-triples.csv`, 'text/csv'))} />
      </Group>
    </Modal>
  );
}
