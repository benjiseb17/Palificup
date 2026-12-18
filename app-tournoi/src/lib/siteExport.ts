import { getConfig } from "./config";
import { computeClassement, planBrackets } from "./scoring";
import { externalTabs, readExternalRaw, writeExternalRanges } from "./sheets";
import { loadTournamentData } from "./tournament";

/**
 * Export of the evening's results to the Google Sheet behind the
 * palificup.fr classement page. That page reads a "history" tab laid out as
 *   Joueur | Résultat T1 | Points T1 | Résultat T2 | Points T2 | … T5
 * (one row per player, every tournament ever played), and its ranking tab is
 * computed from it. This fills the column pair of one tournament: existing
 * players get their result on their own row, new players get a new row.
 */

/** gid of the history tab, as in the site's published CSV link. */
const HISTORY_GID = 1402194630;
export const DEFAULT_SLOT = 5;
const MAX_SLOT = 5; // the site page only reads T1…T5

export type ExportLine = { name: string; result: string; points: number; row: number | null };

export type SiteExportReport = {
  tab: string;
  slot: number;
  ready: boolean;
  /** Players still in play: the tournament isn't over yet. */
  stillPlaying: number;
  updated: ExportLine[];
  added: ExportLine[];
  /** Cells that already held something else for this tournament (overwritten on apply). */
  overwritten: { name: string; before: string; after: string }[];
  /** New names close to an existing one: probably the same person spelled differently. */
  lookAlikes: { name: string; existing: string }[];
  /** Names still numbered "(2)" from the ticket import: not exported. */
  unnamed: string[];
  applied: boolean;
};

/** Site wording for each way of leaving the tournament (same as past seasons). */
export function siteResultLabel(stage: string): string {
  switch (stage) {
    case "Vainqueur":
      return "Vainqueur";
    case "Vainqueur (repêchage)":
      return "Vainqueur + Repêchage";
    case "Finaliste":
      return "Finaliste";
    case "Finaliste (repêchage)":
      return "Finaliste repêchage";
    case "Poules":
      return "Poules";
  }
  const m = /^(Quart|Demi|Finale) ([AB])$/.exec(stage);
  if (!m) return stage;
  const [, round, bracket] = m;
  if (bracket === "A") return round === "Finale" ? "Finale A" : round;
  return round === "Quart" ? "Quart repechage" : `${round} repêchage`;
}

export function siteSheetId(raw: string | undefined): string {
  const v = (raw ?? "").trim() || process.env.SITE_SHEET_ID || "";
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(v);
  return m ? m[1] : v;
}

const key = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-'’.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

function looksAlike(a: string, b: string) {
  if (distance(a, b) <= 2) return true;
  const [fa, ...ra] = a.split(" ");
  const [fb, ...rb] = b.split(" ");
  // Same last name and same first initial ("Matt Babak" / "Matthieu Babak").
  return ra.join(" ") === rb.join(" ") && ra.length > 0 && fa[0] === fb[0];
}

function colLetter(index: number) {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Pure part: what gets written where. `history` is the tab's raw rows, header first. */
export function planSiteExport(
  results: { name: string; stage: string; points: number }[],
  history: string[][],
  slot: number
) {
  const resultCol = 1 + (slot - 1) * 2;
  const pointsCol = resultCol + 1;
  const rowsByKey = new Map<string, number>();
  const existingNames: string[] = [];
  history.slice(1).forEach((r, i) => {
    const name = (r[0] ?? "").trim();
    if (!name) return;
    existingNames.push(name);
    if (!rowsByKey.has(key(name))) rowsByKey.set(key(name), i + 2); // sheet rows are 1-based, + header
  });
  let nextRow = history.length + 1;

  const updated: ExportLine[] = [];
  const added: ExportLine[] = [];
  const overwritten: SiteExportReport["overwritten"] = [];
  const lookAlikes: SiteExportReport["lookAlikes"] = [];
  const unnamed: string[] = [];
  const data: { range: string; values: (string | number)[][] }[] = [];

  for (const r of results) {
    if (/\(\d+\)\s*$/.test(r.name)) {
      unnamed.push(r.name);
      continue;
    }
    const result = siteResultLabel(r.stage);
    const row = rowsByKey.get(key(r.name));
    if (row) {
      const before = history[row - 1] ?? [];
      const was = [before[resultCol] ?? "", before[pointsCol] ?? ""].filter(Boolean).join(" · ");
      if (was && was !== `${result} · ${r.points}`) {
        overwritten.push({ name: r.name, before: was, after: `${result} · ${r.points}` });
      }
      updated.push({ name: r.name, result, points: r.points, row });
      data.push({ range: `${colLetter(resultCol)}${row}:${colLetter(pointsCol)}${row}`, values: [[result, r.points]] });
    } else {
      const k = key(r.name);
      const near = existingNames.find((n) => looksAlike(k, key(n)));
      if (near) lookAlikes.push({ name: r.name, existing: near });
      const values: (string | number)[] = Array(pointsCol + 1).fill("");
      values[0] = r.name;
      values[resultCol] = result;
      values[pointsCol] = r.points;
      added.push({ name: r.name, result, points: r.points, row: nextRow });
      data.push({ range: `A${nextRow}:${colLetter(pointsCol)}${nextRow}`, values: [values] });
      rowsByKey.set(k, nextRow);
      nextRow++;
    }
  }

  // Name the columns if the header doesn't yet.
  const header = history[0] ?? [];
  if (!(header[resultCol] ?? "").trim() || !(header[pointsCol] ?? "").trim()) {
    data.push({
      range: `${colLetter(resultCol)}1:${colLetter(pointsCol)}1`,
      values: [[`Résultat T${slot}`, `Points T${slot}`]],
    });
  }

  const byName = (a: ExportLine, b: ExportLine) => a.name.localeCompare(b.name, "fr");
  return { updated: updated.sort(byName), added: added.sort(byName), overwritten, lookAlikes, unnamed, data };
}

export async function exportToSite(opts: { apply: boolean }): Promise<SiteExportReport> {
  const config = await getConfig();
  const spreadsheetId = siteSheetId(config.site_sheet_id);
  if (!spreadsheetId) {
    throw new Error("Colle d'abord le lien du Google Sheet du classement du site.");
  }
  const slot = Number(config.site_tournament_slot) || DEFAULT_SLOT;
  if (slot < 1 || slot > MAX_SLOT) {
    throw new Error(`Le site ne lit que les tournois T1 à T${MAX_SLOT}.`);
  }

  const tabs = await externalTabs(spreadsheetId);
  const tab =
    tabs.find((t) => t.gid === HISTORY_GID) ?? tabs.find((t) => /histor/i.test(t.title));
  if (!tab) throw new Error("Onglet historique introuvable dans ce Sheet.");

  const d = await loadTournamentData();
  const plan = planBrackets(d.rounds, d.seats, {
    tableTargets: d.tableTargets,
    qualifierTargets: d.qualifierTargets,
    finalSeats: d.finalSeats,
    repechageEnabled: d.repechageEnabled,
    bRepechageCount: d.bRepechageCount,
  });
  const individual = computeClassement(
    d.players,
    d.rounds,
    d.seats,
    d.repechageEnabled,
    d.pouleQualifiers,
    d.qualifierTargets,
    plan
  );
  const settled = individual.filter((e) => !e.provisional);
  const stillPlaying = individual.length - settled.length;
  const ready = individual.length > 0 && stillPlaying === 0;

  const history = await readExternalRaw(spreadsheetId, tab.title);
  const planned = planSiteExport(
    settled.map((e) => ({ name: e.player.name.trim(), stage: e.stage, points: e.points })),
    history,
    slot
  );

  const report: SiteExportReport = {
    tab: tab.title,
    slot,
    ready,
    stillPlaying,
    updated: planned.updated,
    added: planned.added,
    overwritten: planned.overwritten,
    lookAlikes: planned.lookAlikes,
    unnamed: planned.unnamed,
    applied: false,
  };

  if (opts.apply) {
    if (!ready) {
      throw new Error("Le tournoi n'est pas terminé : saisis le résultat de la Grande Finale avant d'exporter.");
    }
    await writeExternalRanges(
      spreadsheetId,
      planned.data.map((x) => ({ ...x, range: `'${tab.title}'!${x.range}` }))
    );
    report.applied = true;
  }
  return report;
}
