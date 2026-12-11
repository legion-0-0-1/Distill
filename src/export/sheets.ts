/**
 * Google Sheets sync. Runs entirely in the browser:
 *  - sign-in uses Google Identity Services with the `drive.file` scope only
 *    (access to files this app creates, nothing else in the person's Drive);
 *  - data goes straight from the browser to the person's own spreadsheet.
 * The access token lives in memory and is never stored.
 *
 * Needs PUBLIC_GOOGLE_CLIENT_ID at build time (a free OAuth client from Google Cloud).
 */
import type { Project } from '../engine/types';
import { buildTables, type Table } from './tables';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const CLIENT_ID = (import.meta.env.PUBLIC_GOOGLE_CLIENT_ID as string | undefined) ?? '';

export const sheetsAvailable = () => !!CLIENT_ID;

interface TokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void;
            error_callback?: (e: { type: string }) => void;
          }) => TokenClient;
        };
      };
    };
  }
}

let token: { value: string; expires: number } | null = null;

function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not reach Google sign-in. Check your connection.'));
    document.head.appendChild(s);
  });
}

async function getToken(): Promise<string> {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error('Google sign-in was cancelled.'));
        token = { value: r.access_token, expires: Date.now() + (r.expires_in ?? 3000) * 1000 };
        resolve(r.access_token);
      },
      error_callback: () => reject(new Error('Google sign-in was closed before it finished.')),
    });
    client.requestAccessToken({ prompt: token ? '' : 'consent' });
  });
}

async function api<T>(url: string, method: string, body?: unknown, attempt = 0): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 429 && attempt < 5) {
    // Over the per-minute quota: wait and retry with exponential backoff.
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt + Math.random() * 500));
    return api(url, method, body, attempt + 1);
  }
  if (res.status === 404) throw Object.assign(new Error('missing'), { code: 404 });
  if (!res.ok) throw new Error(`Google Sheets said: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

const BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

async function createSpreadsheet(project: Project, tables: Table[]) {
  const created = await api<{ spreadsheetId: string; spreadsheetUrl: string; sheets: { properties: { sheetId: number; title: string } }[] }>(BASE, 'POST', {
    properties: { title: `Distill – ${project.name}` },
    sheets: tables.map((t) => ({ properties: { title: t.name, gridProperties: { frozenRowCount: 1 } } })),
  });
  // Bold, highlighted header rows.
  await api(`${BASE}/${created.spreadsheetId}:batchUpdate`, 'POST', {
    requests: created.sheets.map((s) => ({
      repeatCell: {
        range: { sheetId: s.properties.sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 1, green: 0.953, blue: 0.651 } } },
        fields: 'userEnteredFormat(textFormat,backgroundColor)',
      },
    })),
  });
  return { spreadsheetId: created.spreadsheetId, url: created.spreadsheetUrl };
}

async function ensureTabs(id: string, tables: Table[]) {
  const meta = await api<{ sheets: { properties: { title: string } }[] }>(`${BASE}/${id}?fields=sheets.properties.title`, 'GET');
  const have = new Set(meta.sheets.map((s) => s.properties.title));
  const missing = tables.filter((t) => !have.has(t.name));
  if (missing.length) {
    await api(`${BASE}/${id}:batchUpdate`, 'POST', {
      requests: missing.map((t) => ({ addSheet: { properties: { title: t.name, gridProperties: { frozenRowCount: 1 } } } })),
    });
  }
}

/**
 * Writes every table to the person's spreadsheet. Rows are keyed by stable ids and each tab is
 * rewritten in full, so a re-sync updates rows in place and never leaves duplicates.
 * Uses three requests per sync (clear + write + tab check), well inside Google's free quota.
 */
export async function syncToSheets(project: Project, includeText: boolean): Promise<NonNullable<Project['sync']>> {
  if (!CLIENT_ID) throw new Error('Google Sheets sync is not set up for this copy of Distill.');
  const tables = buildTables(project, { includeText });
  let target = project.sync ? { spreadsheetId: project.sync.spreadsheetId, url: project.sync.url } : null;
  if (target) {
    try {
      await ensureTabs(target.spreadsheetId, tables);
    } catch (e) {
      if ((e as { code?: number }).code === 404) target = null;
      else throw e;
    }
  }
  if (!target) target = await createSpreadsheet(project, tables);

  await api(`${BASE}/${target.spreadsheetId}/values:batchClear`, 'POST', { ranges: tables.map((t) => `'${t.name}'`) });
  await api(`${BASE}/${target.spreadsheetId}/values:batchUpdate`, 'POST', {
    valueInputOption: 'RAW',
    data: tables.map((t) => ({
      range: `'${t.name}'!A1`,
      values: [t.columns, ...t.rows.map((r) => r.map((v) => (v === null ? '' : typeof v === 'string' ? v.slice(0, 49000) : v)))],
    })),
  });
  return { spreadsheetId: target.spreadsheetId, url: target.url, syncedAt: new Date().toISOString() };
}
