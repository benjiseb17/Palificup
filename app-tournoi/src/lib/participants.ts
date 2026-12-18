import { normalizeName } from "./players";
import { readExternalFresh, readTabRaw, rewriteTab } from "./sheets";

/**
 * Import of the HelloAsso participants list (a separate Google Sheet, one row
 * per ticket) into the app's Players tab. Only names and teams are copied —
 * phone numbers and e-mails stay in the source sheet.
 *
 * Existing players keep their id, bet, présence and the team they picked in
 * the app; new participants are appended with a fresh id. Players missing
 * from the participants list are only removed when asked, and only before the
 * draw (their id could otherwise already be seated at a table).
 */
export const PARTICIPANTS_SHEET_ID =
  process.env.PARTICIPANTS_SHEET_ID || "1yza-Ux2c4fpBX48YaWY4nh0SX07wv-r3DI-wblHsS8M";
const PARTICIPANTS_TAB = "Participants";

type SourceRow = {
  Nom: string;
  Prénom: string;
  Équipe: string;
  Tarif: string;
  Statut: string;
};

/** "DUPICHOT" → "Dupichot", "LE GALL" → "Le Gall"; mixed case is left alone. */
function tidy(part: string) {
  const s = part.trim().replace(/\s+/g, " ");
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  return s.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase());
}

const NO_TEAM = new Set(["", "aucune", "aucun", "non", "-", "/", "pas d'equipe", "pas d’equipe"]);

export type SyncReport = {
  sourceCount: number;
  /** The new Players list, in the participants sheet's order (id 1, 2, 3…). */
  players: { id: string; name: string; team: string }[];
  added: string[];
  removed: string[];
  teamChanged: { name: string; before: string; after: string }[];
  skipped: { name: string; reason: string }[];
  duplicates: string[];
  applied: boolean;
};

/**
 * Replaces the whole Players tab with the HelloAsso participants, in the
 * participants sheet's order, ids renumbered from 1. Teams come from
 * HelloAsso (a player's in-app team is kept only if HelloAsso has none).
 * Already-known players keep their pointage (`present`) and seed, and bets are
 * re-pointed to the renumbered ids. Refused once the draw is done, since
 * tables reference player ids.
 */
export async function syncParticipants(opts: {
  apply: boolean;
  tournamentStarted: boolean;
}): Promise<SyncReport> {
  const source = await readExternalFresh<SourceRow>(PARTICIPANTS_SHEET_ID, PARTICIPANTS_TAB);
  const raw = await readTabRaw("Players");
  const { report, header, finalRows } = planParticipantsSync(source, raw);
  if (opts.apply) {
    if (opts.tournamentStarted) {
      throw new Error(
        "Le tirage a déjà eu lieu : réinitialise d'abord le tournoi (section « Nouveau tournoi »), puis relance l'import."
      );
    }
    if (finalRows.length === 0) {
      throw new Error("Aucun inscrit trouvé dans le Sheet HelloAsso : rien n'a été remplacé.");
    }
    await rewriteTab("Players", header, finalRows, header.includes("present") ? "present" : undefined);
    report.applied = true;
  }
  return report;
}

/** Pure part of the import: what the Players tab becomes, and the report. */
export function planParticipantsSync(source: Partial<SourceRow>[], raw: string[][]) {
  const header = raw[0]?.length ? [...raw[0]] : ["id", "name", "team", "seed"];
  for (const h of ["id", "name", "team", "seed"]) if (!header.includes(h)) header.push(h);
  const col = (h: string) => header.indexOf(h);
  const [iId, iName, iTeam] = [col("id"), col("name"), col("team")];
  const oldRows = raw
    .slice(1)
    .map((r) => header.map((_, i) => r[i] ?? ""))
    .filter((r) => r[iName].trim() !== "");

  const report: SyncReport = {
    sourceCount: 0,
    players: [],
    added: [],
    removed: [],
    teamChanged: [],
    skipped: [],
    duplicates: [],
    applied: false,
  };

  const oldByKey = new Map(oldRows.map((r) => [normalizeName(r[iName]), r]));
  const teamSpelling = new Map<string, string>();
  const seen = new Map<string, number>();
  const entries: { name: string; team: string; old?: string[] }[] = [];

  for (const p of source) {
    const first = tidy(p.Prénom ?? "");
    const last = tidy(p.Nom ?? "");
    const baseName = `${first} ${last}`.trim();
    if (!baseName) continue;
    let name = baseName;
    const status = (p.Statut ?? "").trim().toLowerCase();
    if (status && !status.startsWith("valid")) {
      report.skipped.push({ name, reason: `statut « ${p.Statut} »` });
      continue;
    }
    const tarif = (p.Tarif ?? "").toLowerCase();
    if (tarif && !tarif.includes("joueur")) {
      report.skipped.push({ name, reason: `tarif « ${p.Tarif} »` });
      continue;
    }
    report.sourceCount++;
    // Several tickets under the same name: one buyer paying for friends who
    // will really come. Each ticket is a player, so keep them all, numbered
    // "Hugo Lafaurie (2)", "(3)"… — rename them in the Sheet once you know
    // who they are.
    const baseKey = normalizeName(baseName);
    const n = (seen.get(baseKey) ?? 0) + 1;
    seen.set(baseKey, n);
    if (n > 1) {
      name = `${baseName} (${n})`;
      report.duplicates.push(name);
    }
    const key = normalizeName(name);

    const teamRaw = (p.Équipe ?? "").trim().replace(/\s+/g, " ");
    // Some people type their e-mail in the team field: never copy it (teams are public).
    const looksLikeContact = /@|^\+?\d[\d .]{7,}$/.test(teamRaw);
    if (looksLikeContact) {
      report.skipped.push({ name, reason: "équipe ignorée (e-mail ou téléphone saisi à la place)" });
    }
    let team = NO_TEAM.has(normalizeName(teamRaw)) || looksLikeContact ? "" : teamRaw;
    // "THASSOS" and "Thassos" are the same team: keep the first spelling seen.
    if (team) {
      const k = normalizeName(team);
      team = teamSpelling.get(k) ?? team;
      teamSpelling.set(k, team);
    }
    const old = oldByKey.get(key) ?? oldByKey.get(normalizeName(`${last} ${first}`));
    entries.push({ name, team, old });
  }

  // New ids, in the participants sheet's order.
  const newIdByOldId = new Map<string, string>();
  entries.forEach((e, i) => {
    if (e.old) newIdByOldId.set(e.old[iId], String(i + 1));
  });

  const finalRows = entries.map((e, i) => {
    const r = header.map(() => "");
    r[iId] = String(i + 1);
    r[iName] = e.name;
    const oldTeam = e.old?.[iTeam]?.trim() ?? "";
    r[iTeam] = e.team || oldTeam;
    if (e.old && oldTeam && e.team && normalizeName(oldTeam) !== normalizeName(e.team)) {
      report.teamChanged.push({ name: e.name, before: oldTeam, after: e.team });
    }
    if (col("seed") !== -1 && e.old) r[col("seed")] = e.old[col("seed")];
    if (col("present") !== -1) {
      const was = e.old?.[col("present")]?.trim() ?? "";
      r[col("present")] = was && was.toUpperCase() !== "FALSE" ? "TRUE" : "FALSE";
    }
    if (col("bet") !== -1 && e.old) r[col("bet")] = newIdByOldId.get(e.old[col("bet")].trim()) ?? "";
    if (!e.old) report.added.push(e.name);
    return r;
  });

  const kept = new Set(entries.filter((e) => e.old).map((e) => e.old!));
  report.removed = oldRows.filter((r) => !kept.has(r)).map((r) => r[iName]);
  report.players = finalRows.map((r) => ({ id: r[iId], name: r[iName], team: r[iTeam] }));
  return { report, header, finalRows };
}
