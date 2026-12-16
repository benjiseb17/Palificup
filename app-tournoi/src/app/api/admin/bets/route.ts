import { NextRequest, NextResponse } from "next/server";
import { setPlayerBet, tournamentWinnerId } from "@/lib/bets";
import { setConfig } from "@/lib/config";
import { isAdmin } from "@/lib/session";
import { invalidateTabs } from "@/lib/sheets";
import { loadTournamentData } from "@/lib/tournament";

/**
 * Admin control of the winner bet. Body, any of:
 * - { enabled: boolean } — open/hide the bet for every player
 * - { prize: string } — describe the lot shown to players
 * - { playerId, pickId } — record (or with pickId "" remove) a bet on a
 *   player's behalf, e.g. someone without a phone. Unlike players, the admin
 *   may still do it after the Poules, until the final has a winner.
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);

  if (typeof body?.enabled === "boolean") {
    await setConfig("bets_enabled", body.enabled ? "true" : "false");
  }
  if (typeof body?.prize === "string") {
    await setConfig("bet_prize", body.prize.trim().slice(0, 200));
  }
  if (typeof body?.playerId === "string" && typeof body?.pickId === "string") {
    invalidateTabs(["Players", "Rounds", "Seats"]);
    const { players, rounds, seats } = await loadTournamentData();
    const voter = players.find((p) => p.id === body.playerId);
    const pickId = body.pickId.trim();
    if (!voter) return NextResponse.json({ error: "Joueur introuvable." }, { status: 400 });
    if (pickId !== "" && !players.some((p) => p.id === pickId)) {
      return NextResponse.json({ error: "Joueur parié introuvable." }, { status: 400 });
    }
    if (tournamentWinnerId(rounds, seats)) {
      return NextResponse.json(
        { error: "La finale est jouée : les paris ne peuvent plus changer." },
        { status: 409 }
      );
    }
    await setPlayerBet(voter, pickId);
  }
  return NextResponse.json({ ok: true });
}
