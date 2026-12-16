import { MAX_TABLE_SIZE } from "./bracket";
import type { Player, RoundRow, SeatRow } from "./types";

/**
 * Retardataires: someone who shows up after the draw can still be seated in
 * a Poule, as long as the Poules are still being played. Only tables with no
 * result entered yet (and not already at the max size) can take them.
 */
export function lateJoinOptions(players: Player[], rounds: RoundRow[], seats: SeatRow[]) {
  const started = rounds.length > 0;
  const bracketsGenerated = rounds.some((r) => r.bracket !== "POULE");
  const seated = new Set(seats.map((s) => s.player_id));

  const tables = rounds
    .filter((r) => r.bracket === "POULE")
    .map((r) => {
      const tableSeats = seats.filter((s) => s.round_id === r.round_id);
      return {
        round_id: r.round_id,
        table_number: Number(r.table_number) || 0,
        seatCount: tableSeats.length,
        hasResults: tableSeats.some((s) => s.finish_rank.trim() !== ""),
      };
    })
    .filter((t) => !t.hasResults && t.seatCount < MAX_TABLE_SIZE)
    .sort((a, b) => a.seatCount - b.seatCount || a.table_number - b.table_number)
    .map(({ round_id, table_number, seatCount }) => ({ round_id, table_number, seatCount }));

  const possible = started && !bracketsGenerated && tables.length > 0;
  return {
    possible,
    reason: !started
      ? "Le tournoi n'est pas encore lancé : pointe simplement le joueur présent, il sera dans le tirage."
      : bracketsGenerated
        ? "Les Poules sont terminées : on ne peut plus ajouter de joueur."
        : tables.length === 0
          ? "Toutes les poules ont déjà un résultat (ou sont pleines) : plus de place pour un retardataire."
          : null,
    unseated: players
      .filter((p) => !seated.has(p.id))
      .map((p) => ({ id: p.id, name: p.name }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true })),
    /** Open tables, least filled first (the default choice). */
    tables,
  };
}
