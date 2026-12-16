import { NextRequest, NextResponse } from "next/server";
import { betSettings, betsLocked, setPlayerBet } from "@/lib/bets";
import { findPlayerById } from "@/lib/players";
import { getPlayerSession } from "@/lib/session";
import { invalidateTabs } from "@/lib/sheets";
import { loadTournamentData } from "@/lib/tournament";

/**
 * Records (or changes) the player's pick for the tournament winner. Allowed
 * until the end of the Poules; an empty pickId withdraws the bet.
 */
export async function POST(req: NextRequest) {
  const playerId = await getPlayerSession();
  if (!playerId) {
    return NextResponse.json({ error: "not-authenticated" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (typeof body?.pickId !== "string") {
    return NextResponse.json({ error: "Choisis un joueur." }, { status: 400 });
  }
  const pickId = body.pickId.trim();

  // Fresh read: the deadline and the player row must not come from a stale cache.
  invalidateTabs(["Players", "Rounds", "Seats"]);
  const { players, rounds, seats, config } = await loadTournamentData();
  if (!betSettings(config).enabled) {
    return NextResponse.json({ error: "Les paris ne sont pas ouverts." }, { status: 409 });
  }
  const me = players.find((p) => p.id === playerId) ?? (await findPlayerById(playerId));
  if (!me) {
    return NextResponse.json({ error: "not-authenticated" }, { status: 401 });
  }
  if (betsLocked(rounds, seats)) {
    return NextResponse.json(
      { error: "Les paris sont fermés : les Poules sont terminées." },
      { status: 409 }
    );
  }
  if (pickId !== "" && !players.some((p) => p.id === pickId)) {
    return NextResponse.json({ error: "Ce joueur n'existe pas." }, { status: 400 });
  }

  await setPlayerBet(me, pickId);
  return NextResponse.json({ ok: true, pickId });
}
