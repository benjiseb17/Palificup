/**
 * Same import as the admin's « Inscrits HelloAsso » section, from a terminal.
 * Replaces the whole Players tab with the HelloAsso participants (ids from 1).
 *   npm run sync:participants             → aperçu, rien n'est écrit
 *   npm run sync:participants -- --apply  → remplace l'onglet Players (avant le tirage seulement)
 */
import { syncParticipants } from "../src/lib/participants";
import { getRounds } from "../src/lib/rounds";

async function main() {
  const apply = process.argv.includes("--apply");
  const report = await syncParticipants({ apply, tournamentStarted: (await getRounds()).length > 0 });
  const list = (xs: string[]) => (xs.length ? xs.map((x) => `   - ${x}`).join("\n") : "   (aucun)");
  console.log(`Inscrits « Place joueur » validés : ${report.sourceCount}`);
  console.log(`\nNouvelle liste (${report.players.length}) :\n${list(report.players.map((p) => `${p.id}. ${p.name}${p.team ? ` · ${p.team}` : ""}`))}`);
  console.log(`\nNouveaux par rapport à l'appli (${report.added.length})`);
  console.log(`\nRetirés de l'appli (${report.removed.length}) :\n${list(report.removed)}`);
  console.log(`\nÉquipe remplacée par celle de HelloAsso (${report.teamChanged.length}) :\n${list(report.teamChanged.map((t) => `${t.name} : « ${t.before} » → « ${t.after} »`))}`);
  console.log(`\nIgnorés (${report.skipped.length}) :\n${list(report.skipped.map((s) => `${s.name} (${s.reason})`))}`);
  if (report.duplicates.length) console.log(`\nPlusieurs billets au même nom (gardés et numérotés) :\n${list(report.duplicates)}`);
  console.log(`\n${report.applied ? "✅ Onglet Players remplacé" : "Aperçu seulement (ajoute --apply pour écrire)"}`);
}

main().catch((e) => {
  console.error("Erreur :", e?.message ?? e);
  process.exit(1);
});
