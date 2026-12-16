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
  toAdd: { name: string; team: string }[];
  teamFilled: { name: string; team: string }[];
  teamDiffers: { name: string; inApp: string; inHelloAsso: string }[];
  missing: { id: string; name: string }[];
  removed: { id: string; name: string }[];
  skipped: { name: string; reason: string }[];
  duplicates: string[];
  applied: boolean;
  totalAfter: number;
};

export async function syncParticipants(opts: {
  apply: boolean;
  removeMissing: boolean;
  tournamentStarted: boolean;
}): Promise<SyncReport> {
  const source = await readExternalFresh<SourceRow>(PARTICIPANTS_SHEET_ID, PARTICIPANTS_TAB);
  const raw = await readTabRaw("Players");
  const { report, header, finalRows } = planParticipantsSync(source, raw, opts);
  const changed =
    report.toAdd.length > 0 || report.teamFilled.length > 0 || report.removed.length > 0;
  if (opts.apply && changed) {
    await rewriteTab("Players", header, finalRows, header.includes("present") ? "present" : undefined);
    report.applied = true;
  }
  return report;
}

/** Pure part of the import: what the Players tab becomes, and the report. */
export function planParticipantsSync(
  source: Partial<SourceRow>[],
  raw: string[][],
  opts: { removeMissing: boolean; tournamentStarted: boolean }
) {
  const header = raw[0]?.length ? [...raw[0]] : ["id", "name", "team", "seed"];
  const col = (h: string) => header.indexOf(h);
  const [iId, iName, iTeam] = [col("id"), col("name"), col("team")];
  const rows = raw
    .slice(1)
    .map((r) => header.map((_, i) => r[i] ?? ""))
    .filter((r) => r.some((c) => c.trim() !== "" && c !== "FALSE"));

  const report: SyncReport = {
    sourceCount: 0,
    toAdd: [],
    teamFilled: [],
    teamDiffers: [],
    missing: [],
    removed: [],
    skipped: [],
    duplicates: [],
    applied: false,
    totalAfter: rows.length,
  };

  const byKey = new Map(rows.map((r) => [normalizeName(r[iName]), r]));
  const teamSpelling = new Map<string, string>();
  rows.forEach((r) => {
    const t = (r[iTeam] ?? "").trim();
    if (t && !teamSpelling.has(normalizeName(t))) teamSpelling.set(normalizeName(t), t);
  });
  const seen = new Set<string>();
  const matched = new Set<string[]>();

  for (const p of source) {
    const first = tidy(p.Prénom ?? "");
    const last = tidy(p.Nom ?? "");
    const name = `${first} ${last}`.trim();
    if (!name) continue;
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
    const key = normalizeName(name);
    if (seen.has(key)) {
      report.duplicates.push(name);
      continue;
    }
    seen.add(key);

    const teamRaw = (p.Équipe ?? "").trim().replace(/\s+/g, " ");
    // Some people type their e-mail in the team field: never copy it (teams are public).
    const looksLikeContact = /@|^\+?\d[\d .]{7,}$/.test(teamRaw);
    let team = NO_TEAM.has(normalizeName(teamRaw)) || looksLikeContact ? "" : teamRaw;
    if (looksLikeContact) report.skipped.push({ name, reason: "équipe ignorée (e-mail ou téléphone saisi à la place)" });
    // "THASSOS" and "Thassos" are the same team: keep one spelling, the app's
    // if it already exists there, otherwise the first one seen.
    if (team) {
      const k = normalizeName(team);
      team = teamSpelling.get(k) ?? team;
      teamSpelling.set(k, team);
    }
    const existing = byKey.get(key) ?? byKey.get(normalizeName(`${last} ${first}`));
    if (existing) {
      matched.add(existing);
      const current = existing[iTeam]?.trim() ?? "";
      if (!current && team) {
        existing[iTeam] = team;
        report.teamFilled.push({ name: existing[iName], team });
      } else if (team && current && normalizeName(current) !== normalizeName(team)) {
        report.teamDiffers.push({ name: existing[iName], inApp: current, inHelloAsso: team });
      }
    } else {
      report.toAdd.push({ name, team });
    }
  }

  report.missing = rows.filter((r) => !matched.has(r)).map((r) => ({ id: r[iId], name: r[iName] }));

  let kept = rows;
  if (opts.removeMissing) {
    if (opts.tournamentStarted) {
      throw new Error("Le tirage a eu lieu : on ne peut plus retirer de joueurs de la liste.");
    }
    kept = rows.filter((r) => matched.has(r));
    report.removed = report.missing;
  }

  let nextId = Math.max(0, ...rows.map((r) => Number(r[iId]) || 0)) + 1;
  const added = report.toAdd.map((a) => {
    const r = header.map(() => "");
    r[iId] = String(nextId++);
    r[iName] = a.name;
    r[iTeam] = a.team;
    if (col("present") !== -1) r[col("present")] = "FALSE";
    return r;
  });
  const finalRows = [...kept, ...added];
  report.totalAfter = finalRows.length;
  return { report, header, finalRows };
}
