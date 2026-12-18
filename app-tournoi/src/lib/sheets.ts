import { google } from "googleapis";

const DEMO_MODE = process.env.DEMO_MODE === "1";

let cachedSheetsApi: ReturnType<typeof google.sheets> | null = null;

function getAuth() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_PRIVATE_KEY;
  if (!email || !rawKey) {
    throw new Error(
      "GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY manquants (voir .env.local)"
    );
  }
  const key = rawKey.replace(/\\n/g, "\n");
  return new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}

function getSheetsApi() {
  if (!cachedSheetsApi) {
    cachedSheetsApi = google.sheets({ version: "v4", auth: getAuth() });
  }
  return cachedSheetsApi;
}

function getSheetId(): string {
  const id = process.env.GOOGLE_SHEET_ID;
  if (!id) throw new Error("GOOGLE_SHEET_ID manquant (voir .env.local)");
  return id;
}

type CacheEntry = { data: string[][]; expires: number };

/**
 * The app's own operational tabs. They are read together on nearly every
 * request (players, rounds, seats and config all feed the same screens), so a
 * cold read fetches every one that's due in a SINGLE batchGet call: Google's
 * read quota is counted per request, and 4 tabs used to cost 4 requests.
 */
const OPERATIONAL_TABS = ["Players", "Rounds", "Seats", "Config"];

type TabCacheEntry = { data: string[][]; fetchedAt: number };
const cache = new Map<string, TabCacheEntry>();
/** Reads already on their way to Google, so concurrent requests share one call. */
const inflight = new Map<string, Promise<string[][]>>();
/** Bumped on every write, so a read that started before it never gets cached. */
const generation = new Map<string, number>();
const CACHE_TTL_MS = 4000;
/** If Google errors out (quota, hiccup), data this fresh is still served rather than failing. */
const MAX_STALE_MS = 60_000;

const generationOf = (tab: string) => generation.get(tab) ?? 0;

function invalidate(tab: string) {
  cache.delete(tab);
  inflight.delete(tab);
  generation.set(tab, generationOf(tab) + 1);
}

/**
 * Forces the next read of these tabs (on this serverless instance) to skip the
 * in-memory cache and hit Google Sheets directly. The cache is per-instance, so a
 * write on one instance doesn't clear another instance's cache — a table that was
 * just created (e.g. Poules -> Tableau B) could still look "not found" on a
 * different instance for up to CACHE_TTL_MS. Call this right before a
 * read-validate-write sequence (like submitting a table result) where a stale
 * read would wrongly reject a valid submission.
 */
export function invalidateTabs(tabs: string[]) {
  tabs.forEach(invalidate);
}

// In-memory backend used only when DEMO_MODE=1, so the app can be tried out
// end-to-end (via /api/demo/seed) without a real Google Sheet / service account.
const demoStore = new Map<string, string[][]>();

/** Deletes every data row of a tab, keeping its header row. */
export async function clearTabRows(tab: string) {
  if (DEMO_MODE) {
    const existing = demoStore.get(tab);
    if (existing && existing.length > 0) demoStore.set(tab, [existing[0]]);
    invalidate(tab);
    return;
  }
  await getSheetsApi().spreadsheets.values.clear({
    spreadsheetId: getSheetId(),
    range: `${tab}!A2:Z`,
  });
  invalidate(tab);
}

type TabResult = { values: string[][] } | { error: unknown };

function httpStatus(error: unknown): number | undefined {
  const e = error as { code?: unknown; status?: unknown } | null;
  const status = e?.status ?? e?.code;
  return typeof status === "number" ? status : undefined;
}

async function fetchTabs(tabs: string[]): Promise<Map<string, TabResult>> {
  const sheets = getSheetsApi();
  const spreadsheetId = getSheetId();
  const readOne = async (tab: string) => {
    const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${tab}!A:Z` });
    return (res.data.values as string[][]) ?? [];
  };

  if (tabs.length === 1) {
    try {
      return new Map([[tabs[0], { values: await readOne(tabs[0]) }]]);
    } catch (error) {
      return new Map([[tabs[0], { error }]]);
    }
  }

  try {
    const res = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: tabs.map((tab) => `${tab}!A:Z`),
    });
    const ranges = res.data.valueRanges ?? [];
    return new Map(
      tabs.map((tab, i): [string, TabResult] => [tab, { values: (ranges[i]?.values as string[][]) ?? [] }])
    );
  } catch (error) {
    // Quota / outage: retrying tab by tab would only burn more quota.
    if (httpStatus(error) !== 400) return new Map(tabs.map((tab) => [tab, { error }]));
    // A missing tab makes the whole batch invalid (400) — read them one by
    // one so the tabs that do exist keep working.
    const settled = await Promise.allSettled(tabs.map(readOne));
    return new Map(
      tabs.map((tab, i): [string, TabResult] => {
        const r = settled[i];
        return [tab, r.status === "fulfilled" ? { values: r.value } : { error: r.reason }];
      })
    );
  }
}

function startFetch(requested: string): Promise<string[][]> {
  const startedAt = Date.now();
  const tabs = [requested];
  if (OPERATIONAL_TABS.includes(requested)) {
    for (const tab of OPERATIONAL_TABS) {
      const hit = cache.get(tab);
      const fresh = hit && startedAt - hit.fetchedAt < CACHE_TTL_MS;
      if (tab !== requested && !fresh && !inflight.has(tab)) tabs.push(tab);
    }
  }
  const startedGen = new Map(tabs.map((tab) => [tab, generationOf(tab)]));
  const batch = fetchTabs(tabs);

  tabs.forEach((tab) => {
    const promise: Promise<string[][]> = batch
      .then((results) => {
        const result = results.get(tab);
        if (!result) throw new Error(`Onglet ${tab} introuvable`);
        if ("error" in result) throw result.error;
        // A write landed while this read was in flight: it may predate it, so don't keep it.
        if (generationOf(tab) === startedGen.get(tab)) {
          cache.set(tab, { data: result.values, fetchedAt: startedAt });
        }
        return result.values;
      })
      .catch((error) => {
        const stale = cache.get(tab);
        if (stale && Date.now() - stale.fetchedAt < MAX_STALE_MS) return stale.data;
        throw error;
      })
      .finally(() => {
        if (inflight.get(tab) === promise) inflight.delete(tab);
      });
    // Tabs fetched only because they were due anyway have no reader to
    // surface a failure to; without this an error would be an unhandled rejection.
    promise.catch(() => {});
    inflight.set(tab, promise);
  });
  return inflight.get(requested)!;
}

async function getRawValues(tab: string): Promise<string[][]> {
  if (DEMO_MODE) return demoStore.get(tab) ?? [];

  const hit = cache.get(tab);
  if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) return hit.data;
  return inflight.get(tab) ?? startFetch(tab);
}

export type SheetRecord<T> = T & { _row: number };

function rowsToRecords<T extends Record<string, string>>(
  values: string[][]
): SheetRecord<T>[] {
  if (values.length === 0) return [];
  const [header, ...rows] = values;
  return rows
    .map((row, i) => {
      const obj = { _row: i + 2 } as SheetRecord<T>;
      header.forEach((h, idx) => {
        (obj as Record<string, string>)[h] = row[idx] ?? "";
      });
      return obj;
    })
    .filter((r) =>
      Object.entries(r).some(([k, v]) => k !== "_row" && String(v) !== "")
    );
}

/** Reads a tab as objects keyed by its header row. Skips fully-blank rows. */
export async function readTab<T extends Record<string, string>>(
  tab: string
): Promise<SheetRecord<T>[]> {
  const values = await getRawValues(tab);
  return rowsToRecords<T>(values);
}

const externalCache = new Map<string, CacheEntry>();
const externalInflight = new Map<string, Promise<string[][]>>();
const EXTERNAL_CACHE_TTL_MS = 60_000;

/**
 * Read-only access to a DIFFERENT spreadsheet than the app's own operational
 * one — e.g. the historical classement maintained separately (palificup.fr).
 * Same service account, just shared as Viewer there. Never writes, never
 * touches DEMO_MODE's in-memory store, and caches longer since this data
 * changes rarely (once per past tournament, not live during a table).
 * Concurrent reads share one call, and if Google fails the last known copy
 * is served however old it is — this data only changes between tournaments.
 */
export async function readExternalTab<T extends Record<string, string>>(
  spreadsheetId: string,
  tab: string
): Promise<SheetRecord<T>[]> {
  const key = `${spreadsheetId}:${tab}`;
  const hit = externalCache.get(key);
  if (hit && hit.expires > Date.now()) return rowsToRecords<T>(hit.data);

  let pending = externalInflight.get(key);
  if (!pending) {
    pending = getSheetsApi()
      .spreadsheets.values.get({ spreadsheetId, range: `${tab}!A:Z` })
      .then((res) => {
        const values = (res.data.values as string[][]) ?? [];
        externalCache.set(key, { data: values, expires: Date.now() + EXTERNAL_CACHE_TTL_MS });
        return values;
      })
      .catch((error) => {
        if (hit) return hit.data;
        throw error;
      })
      .finally(() => {
        externalInflight.delete(key);
      });
    externalInflight.set(key, pending);
  }
  return rowsToRecords<T>(await pending);
}

async function ensureHeaders(tab: string, headers: string[]) {
  if (DEMO_MODE) {
    if (!demoStore.has(tab) || demoStore.get(tab)!.length === 0) {
      demoStore.set(tab, [headers]);
    }
    return;
  }
  const values = await getRawValues(tab);
  if (values.length === 0) {
    await getSheetsApi().spreadsheets.values.update({
      spreadsheetId: getSheetId(),
      range: `${tab}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [headers] },
    });
    invalidate(tab);
  }
}

export async function appendRows(
  tab: string,
  headers: string[],
  rows: Record<string, string | number>[]
) {
  if (rows.length === 0) return;
  await ensureHeaders(tab, headers);
  const values = rows.map((r) => headers.map((h) => String(r[h] ?? "")));

  if (DEMO_MODE) {
    const existing = demoStore.get(tab)!;
    demoStore.set(tab, [...existing, ...values]);
    invalidate(tab);
    return;
  }

  await getSheetsApi().spreadsheets.values.append({
    spreadsheetId: getSheetId(),
    range: `${tab}!A:Z`,
    valueInputOption: "RAW",
    // Write into the existing (already styled) empty rows: inserting new rows
    // would copy the header row's style (white bold text) onto the data.
    insertDataOption: "OVERWRITE",
    requestBody: { values },
  });
  invalidate(tab);
}

function columnLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Patches specific columns of a single existing row (1-indexed, as returned via `_row`). */
export async function updateRowCells(
  tab: string,
  headers: string[],
  rowNumber: number,
  patch: Record<string, string | number>
) {
  if (DEMO_MODE) {
    const existing = demoStore.get(tab);
    if (!existing) return;
    const rowIdx = rowNumber - 1; // rowNumber is 1-indexed including the header row
    Object.entries(patch).forEach(([key, value]) => {
      const colIdx = headers.indexOf(key);
      if (colIdx === -1) throw new Error(`Colonne inconnue "${key}" dans ${tab}`);
      existing[rowIdx][colIdx] = String(value);
    });
    invalidate(tab);
    return;
  }

  const data = Object.entries(patch).map(([key, value]) => {
    const colIdx = headers.indexOf(key);
    if (colIdx === -1) throw new Error(`Colonne inconnue "${key}" dans ${tab}`);
    return {
      range: `${tab}!${columnLetter(colIdx)}${rowNumber}`,
      values: [[String(value)]],
    };
  });
  await getSheetsApi().spreadsheets.values.batchUpdate({
    spreadsheetId: getSheetId(),
    requestBody: { valueInputOption: "RAW", data },
  });
  invalidate(tab);
}

/**
 * Index of a column by its header name, adding the header in the first free
 * column if the tab doesn't have it yet (lets a new column, e.g. Players'
 * `bet`, appear without anyone editing the Sheet by hand).
 */
async function columnIndexFor(tab: string, column: string): Promise<number> {
  invalidate(tab);
  const values = await getRawValues(tab);
  const header = values[0] ?? [];
  const existing = header.indexOf(column);
  if (existing !== -1) return existing;
  const idx = header.length;
  if (DEMO_MODE) {
    const store = demoStore.get(tab) ?? [[]];
    store[0] = [...header, column];
    demoStore.set(tab, store);
  } else {
    await getSheetsApi().spreadsheets.values.update({
      spreadsheetId: getSheetId(),
      range: `${tab}!${columnLetter(idx)}1`,
      valueInputOption: "RAW",
      requestBody: { values: [[column]] },
    });
  }
  invalidate(tab);
  return idx;
}

/** Writes one cell of an existing row, locating the column by its header name. */
export async function setCellByHeader(
  tab: string,
  rowNumber: number,
  column: string,
  value: string
) {
  const colIdx = await columnIndexFor(tab, column);
  if (DEMO_MODE) {
    const store = demoStore.get(tab);
    const row = store?.[rowNumber - 1];
    if (!row) return;
    while (row.length <= colIdx) row.push("");
    row[colIdx] = value;
    invalidate(tab);
    return;
  }
  const cell = value === "TRUE" || value === "FALSE" ? toBool(value) : value;
  await getSheetsApi().spreadsheets.values.update({
    spreadsheetId: getSheetId(),
    range: `${tab}!${columnLetter(colIdx)}${rowNumber}`,
    valueInputOption: "RAW",
    requestBody: { values: [[cell]] },
  });
  invalidate(tab);
}

const toBool = (v: string) => ["true", "vrai", "x", "1", "oui"].includes(v.trim().toLowerCase());

/** Empties a column (header kept) — no-op if the tab has no such column. */
export async function clearColumn(tab: string, column: string) {
  invalidate(tab);
  const values = await getRawValues(tab);
  const colIdx = (values[0] ?? []).indexOf(column);
  if (colIdx === -1) return;
  if (DEMO_MODE) {
    values.slice(1).forEach((row) => {
      if (row.length > colIdx) row[colIdx] = "";
    });
    invalidate(tab);
    return;
  }
  const letter = columnLetter(colIdx);
  await getSheetsApi().spreadsheets.values.clear({
    spreadsheetId: getSheetId(),
    range: `${tab}!${letter}2:${letter}`,
  });
  invalidate(tab);
}

/** Uncached read of another spreadsheet (e.g. the HelloAsso participants list). */
export async function readExternalFresh<T extends Record<string, string>>(
  spreadsheetId: string,
  tab: string
): Promise<SheetRecord<T>[]> {
  const res = await getSheetsApi().spreadsheets.values.get({
    spreadsheetId,
    range: `'${tab}'!A:Z`,
  });
  return rowsToRecords<T>((res.data.values as string[][]) ?? []);
}

/** Raw rows of a tab (header first), skipping the cache. */
export async function readTabRaw(tab: string): Promise<string[][]> {
  invalidate(tab);
  return getRawValues(tab);
}

/**
 * Replaces every data row of a tab (header row kept as given), clearing any
 * leftover rows below. Cell formatting and the sheet's styling are kept; a
 * `checkboxColumn` gets Sheets checkboxes on exactly the written rows.
 */
export async function rewriteTab(
  tab: string,
  header: string[],
  rows: string[][],
  checkboxColumn?: string
) {
  if (DEMO_MODE) {
    demoStore.set(tab, [header, ...rows.map((r) => [...r])]);
    invalidate(tab);
    return;
  }
  const api = getSheetsApi();
  const spreadsheetId = getSheetId();
  const lastCol = columnLetter(header.length - 1);
  const checkboxIdx = checkboxColumn ? header.indexOf(checkboxColumn) : -1;
  // A checkbox cell needs a real boolean: the text "FALSE" breaks its validation.
  const values: (string | boolean)[][] = rows.map((r) =>
    r.map((v, i) => (i === checkboxIdx ? toBool(v) : v))
  );
  await api.spreadsheets.values.clear({ spreadsheetId, range: `${tab}!A2:Z` });
  await api.spreadsheets.values.update({
    spreadsheetId,
    range: `${tab}!A1:${lastCol}${rows.length + 1}`,
    valueInputOption: "RAW",
    requestBody: { values: [header, ...values] },
  });

  if (checkboxIdx !== -1) {
    const meta = await api.spreadsheets.get({ spreadsheetId, fields: "sheets.properties" });
    const sheetId = meta.data.sheets?.find((s) => s.properties?.title === tab)?.properties?.sheetId;
    if (sheetId != null) {
      const col = { startColumnIndex: checkboxIdx, endColumnIndex: checkboxIdx + 1 };
      await api.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            // Nothing below the players: an unchecked box there would read as a phantom row.
            { setDataValidation: { range: { sheetId, startRowIndex: rows.length + 1, ...col } } },
            {
              setDataValidation: {
                range: { sheetId, startRowIndex: 1, endRowIndex: rows.length + 1, ...col },
                rule: { condition: { type: "BOOLEAN" }, showCustomUi: true, strict: true },
              },
            },
          ],
        },
      });
    }
  }
  invalidate(tab);
}

/** Tab titles of another spreadsheet, with their gid (sheetId). */
export async function externalTabs(spreadsheetId: string): Promise<{ gid: number; title: string }[]> {
  const res = await getSheetsApi().spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties.sheetId,sheets.properties.title",
  });
  return (res.data.sheets ?? []).map((s) => ({
    gid: s.properties?.sheetId ?? -1,
    title: s.properties?.title ?? "",
  }));
}

/** Raw rows (header first) of a tab in another spreadsheet, uncached. */
export async function readExternalRaw(spreadsheetId: string, tab: string): Promise<string[][]> {
  const res = await getSheetsApi().spreadsheets.values.get({
    spreadsheetId,
    range: `'${tab}'!A:Z`,
    valueRenderOption: "FORMATTED_VALUE",
  });
  return (res.data.values as string[][]) ?? [];
}

/** Writes several ranges of another spreadsheet in one call (values typed as in the UI). */
export async function writeExternalRanges(
  spreadsheetId: string,
  data: { range: string; values: (string | number)[][] }[]
) {
  if (data.length === 0) return;
  await getSheetsApi().spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "USER_ENTERED", data },
  });
}

/** Empties a range of another spreadsheet (values only, formatting kept). */
export async function clearExternalRange(spreadsheetId: string, range: string) {
  await getSheetsApi().spreadsheets.values.clear({ spreadsheetId, range });
}
