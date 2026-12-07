import { normalizeName } from "./players";
import { readExternalTab } from "./sheets";

const SAISIE_TAB = "Saisie";
const CLASSEMENT_TAB = "Classement";
const MAX_TOURNAMENTS = 5; // T1..T5 columns in the "Saisie" tab today

type SheetRow = Record<string, string>;

export type HistoryEntry = { tournoi: string; resultat: string; points: number };

export type ExternalHistory = {
  tournaments: number;
  totalPoints: number;
  entries: HistoryEntry[];
  /** Rang dans le classement officiel (colonne « Rang » du Sheet) ; null si pas encore classé. */
  rank: number | null;
};

/**
 * Read-only lookup into the Palificup historical classement spreadsheet
 * (palificup.fr), kept and maintained entirely outside this app. Returns
 * `null` when the feature isn't configured (no HISTORY_SHEET_ID) so callers
 * can hide it gracefully, or an entry with `tournaments: 0` when the name
 * isn't found there (first-timer).
 */
export async function getExternalHistory(name: string): Promise<ExternalHistory | null> {
  const sheetId = process.env.HISTORY_SHEET_ID;
  if (!sheetId) return null;

  const target = normalizeName(name);
  const [saisie, classement] = await Promise.all([
    readExternalTab<SheetRow>(sheetId, SAISIE_TAB),
    // The ranking is a bonus: if its tab is missing or unreadable, the
    // per-tournament results must still show.
    readExternalTab<SheetRow>(sheetId, CLASSEMENT_TAB).catch(() => []),
  ]);

  const rankRow = classement.find((r) => normalizeName(r["Joueur"] ?? "") === target);
  const rankValue = Number(rankRow?.["Rang"]);
  const rank = Number.isFinite(rankValue) && rankValue > 0 ? rankValue : null;

  const row = saisie.find((r) => normalizeName(r["Joueur"] ?? "") === target);
  if (!row) return { tournaments: 0, totalPoints: 0, entries: [], rank };

  const entries: HistoryEntry[] = [];
  for (let n = 1; n <= MAX_TOURNAMENTS; n++) {
    const resultat = row[`Résultat T${n}`]?.trim();
    if (resultat) {
      entries.push({ tournoi: `T${n}`, resultat, points: Number(row[`Points T${n}`]) || 0 });
    }
  }

  const tournaments = Number(row["Tournois joués"]) || 0;
  const totalPoints = Number(row["Total Officiel (Top 3)"]) || 0;
  return { tournaments, totalPoints, entries, rank };
}
