import { NextRequest, NextResponse } from "next/server";
import { lateJoinOptions } from "@/lib/lateJoin";
import { normalizeName, playersForDraw } from "@/lib/players";
import { createSeats } from "@/lib/rounds";
import { isAdmin } from "@/lib/session";
import { appendRows, invalidateTabs, setCellByHeader } from "@/lib/sheets";
import { loadTournamentData } from "@/lib/tournament";

/**
 * Seats a retardataire in a Poule after the draw. Body:
 * - { playerId } an already registered player who wasn't drawn, or
 *   { name } someone not in the list yet (added to the Players tab);
 * - optional { round_id } to pick the table, otherwise the least filled
 *   open Poule table.
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const playerId = typeof body?.playerId === "string" ? body.playerId.trim() : "";
  const newName = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  const wantedRound = typeof body?.round_id === "string" ? body.round_id : "";

  invalidateTabs(["Players", "Rounds", "Seats"]);
  const { players, rounds, seats } = await loadTournamentData();
  const options = lateJoinOptions(players, rounds, seats);
  if (!options.possible) {
    return NextResponse.json({ error: options.reason }, { status: 409 });
  }

  const table = wantedRound
    ? options.tables.find((t) => t.round_id === wantedRound)
    : options.tables[0];
  if (!table) {
    return NextResponse.json(
      { error: "Cette table n'accepte plus de joueur (résultat déjà saisi ou table pleine)." },
      { status: 409 }
    );
  }

  let player = playerId ? players.find((p) => p.id === playerId) : undefined;
  if (playerId && !player) {
    return NextResponse.json({ error: "Joueur introuvable." }, { status: 400 });
  }
  if (!player) {
    if (!newName) {
      return NextResponse.json({ error: "Choisis un joueur ou tape un nom." }, { status: 400 });
    }
    const existing = players.find((p) => normalizeName(p.name) === normalizeName(newName));
    if (existing) {
      player = existing;
    } else {
      const nextId = String(Math.max(0, ...players.map((p) => Number(p.id) || 0)) + 1);
      await appendRows("Players", ["id", "name", "team", "seed"], [
        { id: nextId, name: newName, team: "", seed: "" },
      ]);
      invalidateTabs(["Players"]);
      const fresh = await loadTournamentData();
      player = fresh.players.find((p) => p.id === nextId);
      if (!player) {
        return NextResponse.json({ error: "Le joueur n'a pas pu être ajouté." }, { status: 500 });
      }
    }
  }

  if (seats.some((s) => s.player_id === player.id)) {
    return NextResponse.json({ error: `${player.name} est déjà à une table.` }, { status: 409 });
  }

  // Keep the Sheet's pointage consistent: a retardataire is, by definition, présent.
  if (playersForDraw(players).hasPresenceColumn) {
    await setCellByHeader("Players", player._row, "present", "TRUE");
  }
  await createSeats([
    {
      round_id: table.round_id,
      player_id: player.id,
      from_round_id: "",
      from_rank: "",
      finish_rank: "",
    },
  ]);

  return NextResponse.json({
    ok: true,
    message: `${player.name} ajouté à la table ${table.table_number} (${table.seatCount + 1} joueurs).`,
  });
}
