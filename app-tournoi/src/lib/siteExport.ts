import { getConfig } from "./config";
import { computeClassement, planBrackets } from "./scoring";
import { clearExternalRange, externalTabs, readExternalRaw, writeExternalRanges } from "./sheets";
import { loadTournamentData } from "./tournament";

/**
 * Export of the evening's results to the Google Sheet behind the
 * palificup.fr classement ("Classement_Perudo"). That Sheet has its own
 * import flow, which this follows exactly:
 *   - tab "Import Tn": Participant | Résultat from row 4 — the Saisie tab
 *     looks each player's result up there and its barème turns it into points;
 *   - a new player only needs their name typed in the first empty row of
 *     Saisie's column A (rows are pre-filled with formulas).
 * Names already in Saisie are written with Saisie's exact spelling so the
 * sheet's lookups match.
 */

const SAISIE = "Saisie";
const SAISIE_LAST_ROW = 399; // formulas are ready down to this row
export const DEFAULT_SLOT = 6;
const MAX_SLOT = 6; // columns the Saisie tab and the site page handle

export type ExportLine = { name: string; result: string; points: number };

export type SiteExportReport = {
  tab: string;
  slot: number;
  ready: boolean;
  /** Players still in play: the tournament isn't over yet. */
  stillPlaying: number;
  updated: ExportLine[];
  added: ExportLine[];
  /** Results already in the import tab that will change. */
  overwritten: { name: string; before: string; after: string }[];
  /** New names close to an existing one: probably the same person spelled differently. */
  lookAlikes: { name: string; existing: string }[];
  /** Names still numbered "(2)" from the ticket import: not exported. */
  unnamed: string[];
  /** Results whose points in the Sheet's barème differ from the app's. */
  baremeMismatch: string[];
  applied: boolean;
};

/** Wording of the Sheet's barème (Saisie, columns Barème/Points). */
export function siteResultLabel(stage: string): string {
  switch (stage) {
    case "Vainqueur":
      return "Vainqueur";
    case "Vainqueur (repêchage)":
      return "Vainqueur + Repêchage";
    case "Finaliste":
      return "Finaliste";
    case "Finaliste (repêchage)":
      return "Vainqueur repêchage - Finaliste";
    case "Quart A":
      return "Quart";
    case "Demi A":
    case "Finale A": // only with a huge field; worth the same as a Demi A
      return "Demi";
    case "Quart B":
    case "Poules": // only without repêchage: 10 pts, same as a Quart repêchage
      return "Quart repêchage";
    case "Demi B":
      return "Demi repêchage";
    case "Finale B":
      return "Finaliste repêchage (2e/3e)";
  }
  return stage;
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

/** Pure part: rows for the import tab, and the new names for Saisie. */
export function planSiteExport(
  results: { name: string; stage: string; points: number }[],
  saisieNames: string[], // Saisie column A from row 2 ("" for empty rows)
  currentImport: string[][], // import tab rows from row 4: [name, result]
  bareme: Map<string, number>
) {
  const byKey = new Map<string, string>();
  saisieNames.forEach((n) => {
    if (n.trim() && !byKey.has(key(n))) byKey.set(key(n), n);
  });
  const existingNames = [...byKey.values()];
  const freeRows = saisieNames
    .map((n, i) => (n.trim() ? -1 : i + 2))
    .filter((r) => r > 0 && r <= SAISIE_LAST_ROW);
  const before = new Map(currentImport.filter((r) => r[0]).map((r) => [key(r[0]), r[1] ?? ""]));

  const updated: ExportLine[] = [];
  const added: ExportLine[] = [];
  const overwritten: SiteExportReport["overwritten"] = [];
  const lookAlikes: SiteExportReport["lookAlikes"] = [];
  const unnamed: string[] = [];
  const baremeMismatch = new Set<string>();
  const importRows: string[][] = [];
  const newNames: { row: number; name: string }[] = [];

  for (const r of results) {
    if (/\(\d+\)\s*$/.test(r.name)) {
      unnamed.push(r.name);
      continue;
    }
    const result = siteResultLabel(r.stage);
    const inBareme = bareme.get(result);
    if (inBareme !== r.points) {
      baremeMismatch.add(`${result} : ${inBareme ?? "absent du barème"} dans le Sheet, ${r.points} dans l'appli`);
    }
    const k = key(r.name);
    let name = byKey.get(k);
    if (name) {
      updated.push({ name, result, points: r.points });
    } else {
      const near = existingNames.find((n) => looksAlike(k, key(n)));
      if (near) lookAlikes.push({ name: r.name, existing: near });
      const row = freeRows.shift();
      if (!row) throw new Error("Plus de ligne libre dans l'onglet Saisie pour les nouveaux joueurs.");
      name = r.name;
      byKey.set(k, name);
      newNames.push({ row, name });
      added.push({ name, result, points: r.points });
    }
    const was = before.get(k);
    if (was && was !== result) overwritten.push({ name, before: was, after: result });
    importRows.push([name, result]);
  }

  const byName = (a: ExportLine, b: ExportLine) => a.name.localeCompare(b.name, "fr");
  return {
    updated: updated.sort(byName),
    added: added.sort(byName),
    overwritten,
    lookAlikes,
    unnamed,
    baremeMismatch: [...baremeMismatch],
    importRows,
    newNames,
  };
}

export async function exportToSite(opts: { apply: boolean }): Promise<SiteExportReport> {
  const config = await getConfig();
  const spreadsheetId = siteSheetId(config.site_sheet_id);
  if (!spreadsheetId) {
    throw new Error("Colle d'abord le lien du Google Sheet du classement du site.");
  }
  const slot = Number(config.site_tournament_slot) || DEFAULT_SLOT;
  if (slot < 1 || slot > MAX_SLOT) throw new Error(`Le classement ne gère que les tournois T1 à T${MAX_SLOT}.`);

  const tabs = (await externalTabs(spreadsheetId)).map((t) => t.title);
  const importTab = `Import T${slot}`;
  if (!tabs.includes(SAISIE)) throw new Error("Onglet « Saisie » introuvable dans ce Sheet.");
  if (!tabs.includes(importTab)) throw new Error(`Onglet « ${importTab} » introuvable dans ce Sheet.`);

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

  const saisie = await readExternalRaw(spreadsheetId, SAISIE);
  const header = saisie[0] ?? [];
  const iBareme = header.findIndex((h) => h.trim() === "Barème");
  const bareme = new Map<string, number>();
  if (iBareme !== -1) {
    saisie.slice(1).forEach((r) => {
      const label = (r[iBareme] ?? "").trim();
      if (label) bareme.set(label, Number(r[iBareme + 1]));
    });
  }
  const saisieNames = Array.from({ length: SAISIE_LAST_ROW - 1 }, (_, i) => saisie[i + 1]?.[0] ?? "");
  const currentImport = (await readExternalRaw(spreadsheetId, importTab)).slice(3);

  const planned = planSiteExport(
    settled.map((e) => ({ name: e.player.name.trim(), stage: e.stage, points: e.points })),
    saisieNames,
    currentImport,
    bareme
  );

  const report: SiteExportReport = {
    tab: importTab,
    slot,
    ready,
    stillPlaying,
    updated: planned.updated,
    added: planned.added,
    overwritten: planned.overwritten,
    lookAlikes: planned.lookAlikes,
    unnamed: planned.unnamed,
    baremeMismatch: planned.baremeMismatch,
    applied: false,
  };

  if (opts.apply) {
    if (!ready) {
      throw new Error("Le tournoi n'est pas terminé : saisis le résultat de la Grande Finale avant d'exporter.");
    }
    await clearExternalRange(spreadsheetId, `'${importTab}'!A4:B1000`);
    await writeExternalRanges(spreadsheetId, [
      { range: `'${importTab}'!A4:B${3 + planned.importRows.length}`, values: planned.importRows },
      ...planned.newNames.map((n) => ({ range: `'${SAISIE}'!A${n.row}`, values: [[n.name]] })),
    ]);
    report.applied = true;
  }
  return report;
}
