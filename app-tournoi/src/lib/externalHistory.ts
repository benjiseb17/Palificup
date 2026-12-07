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
  /** Combien de joueurs partagent ce rang (les égalités sont fréquentes en bas de classement). */
  rankTies: number;
  /** Nombre de joueurs dans le classement officiel. */
  rankedPlayers: number;
};

/**
 * Read-only lookup into the Palificup historical classement spreadsheet
 * (palificup.fr), kept and maintained entirely outside this app. Returns
 * `null` when the feature isn't configured (no HISTORY_SHEET_ID) so callers
 * can hide it gracefully, or an entry with `tournaments: 0` when the name
 * isn't found there (first-timer).
 *
 * Takes several names at once because a table's screen needs everyone at it:
 * each sheet tab is read a single time for the whole batch.
 */
export async function getExternalHistories(names: string[]): Promise<ExternalHistory[] | null> {
  const sheetId = process.env.HISTORY_SHEET_ID;
  if (!sheetId) return null;

  const [saisie, classement] = await Promise.all([
    readExternalTab<SheetRow>(sheetId, SAISIE_TAB),
    // The ranking is a bonus: if its tab is missing or unreadable, the
    // per-tournament results must still show.
    readExternalTab<SheetRow>(sheetId, CLASSEMENT_TAB).catch(() => []),
  ]);

  const saisieByName = new Map<string, SheetRow>();
  saisie.forEach((r) => saisieByName.set(normalizeName(r["Joueur"] ?? ""), r));

  const rankByName = new Map<string, number>();
  const playersPerRank = new Map<number, number>();
  classement.forEach((r) => {
    const name = normalizeName(r["Joueur"] ?? "");
    const rank = Number(r["Rang"]);
    if (!name || !Number.isFinite(rank) || rank <= 0) return;
    rankByName.set(name, rank);
    playersPerRank.set(rank, (playersPerRank.get(rank) ?? 0) + 1);
  });

  return names.map((name) => {
    const target = normalizeName(name);
    const rank = rankByName.get(target) ?? null;
    const ranking = {
      rank,
      rankTies: rank === null ? 0 : (playersPerRank.get(rank) ?? 1),
      rankedPlayers: rankByName.size,
    };

    const row = saisieByName.get(target);
    if (!row) return { tournaments: 0, totalPoints: 0, entries: [], ...ranking };

    const entries: HistoryEntry[] = [];
    for (let n = 1; n <= MAX_TOURNAMENTS; n++) {
      const resultat = row[`Résultat T${n}`]?.trim();
      if (resultat) {
        entries.push({ tournoi: `T${n}`, resultat, points: Number(row[`Points T${n}`]) || 0 });
      }
    }

    const tournaments = Number(row["Tournois joués"]) || 0;
    const totalPoints = Number(row["Total Officiel (Top 3)"]) || 0;
    return { tournaments, totalPoints, entries, ...ranking };
  });
}

export async function getExternalHistory(name: string): Promise<ExternalHistory | null> {
  const histories = await getExternalHistories([name]);
  return histories ? histories[0] : null;
}
