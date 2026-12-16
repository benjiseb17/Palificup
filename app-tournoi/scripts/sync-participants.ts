/**
 * Same import as the admin's « Inscrits HelloAsso » section, from a terminal:
 *   npm run sync:participants                  → aperçu, rien n'est écrit
 *   npm run sync:participants -- --apply       → écrit dans l'onglet Players
 *   npm run sync:participants -- --apply --remove-missing
 *        → retire aussi les joueurs absents des inscrits (avant le tirage seulement)
 */
import { syncParticipants } from "../src/lib/participants";
import { getRounds } from "../src/lib/rounds";

const apply = process.argv.includes("--apply");
const removeMissing = process.argv.includes("--remove-missing");

async function main() {
const report = await syncParticipants({
  apply,
  removeMissing,
  tournamentStarted: (await getRounds()).length > 0,
});
const list = (xs: string[]) => (xs.length ? xs.map((x) => `   - ${x}`).join("\n") : "   (aucun)");
console.log(`Inscrits « Place joueur » validés : ${report.sourceCount}`);
console.log(`\nÀ ajouter (${report.toAdd.length}) :\n${list(report.toAdd.map((a) => `${a.name}${a.team ? ` · ${a.team}` : ""}`))}`);
console.log(`\nÉquipe complétée (${report.teamFilled.length}) :\n${list(report.teamFilled.map((t) => `${t.name} → ${t.team}`))}`);
console.log(`\nÉquipe différente, laissée telle quelle (${report.teamDiffers.length}) :\n${list(report.teamDiffers.map((t) => `${t.name} : appli « ${t.inApp} », HelloAsso « ${t.inHelloAsso} »`))}`);
console.log(`\nDans l'appli mais pas dans les inscrits (${report.missing.length})${removeMissing ? " — retirés" : ""} :\n${list(report.missing.map((m) => m.name))}`);
console.log(`\nIgnorés (${report.skipped.length}) :\n${list(report.skipped.map((s) => `${s.name} (${s.reason})`))}`);
if (report.duplicates.length) console.log(`\nEn double dans HelloAsso :\n${list(report.duplicates)}`);
console.log(`\n${apply ? (report.applied ? "✅ Écrit dans l'onglet Players" : "Rien à changer") : "Aperçu seulement (ajoute --apply pour écrire)"} · ${report.totalAfter} joueurs après import.`);
}

main().catch((e) => {
  console.error("Erreur :", e?.message ?? e);
  process.exit(1);
});
