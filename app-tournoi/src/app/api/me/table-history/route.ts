import { NextRequest, NextResponse } from "next/server";
import { getExternalHistories } from "@/lib/externalHistory";
import { getPlayers } from "@/lib/players";
import { getSeats } from "@/lib/rounds";
import { getPlayerSession } from "@/lib/session";

/**
 * Past-tournament record + official classement rank for everyone seated at
 * the caller's own table, in one go (powers the summary shown on each
 * opponent's row). Only the people at a table the caller actually sits at
 * can be looked up this way, so it's not a way to browse the whole roster.
 */
export async function GET(req: NextRequest) {
  const playerId = await getPlayerSession();
  if (!playerId) {
    return NextResponse.json({ error: "not-authenticated" }, { status: 401 });
  }

  const roundId = req.nextUrl.searchParams.get("round_id")?.trim() ?? "";
  const [seats, players] = await Promise.all([getSeats(), getPlayers()]);
  const tableSeats = seats.filter((s) => s.round_id === roundId);
  if (!roundId || !tableSeats.some((s) => s.player_id === playerId)) {
    return NextResponse.json({ error: "Table introuvable." }, { status: 403 });
  }

  const seated = tableSeats
    .map((s) => players.find((p) => p.id === s.player_id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const histories = await getExternalHistories(seated.map((p) => p.name)).catch(() => null);
  if (!histories) return NextResponse.json({ available: false });

  return NextResponse.json({
    available: true,
    histories: Object.fromEntries(seated.map((p, i) => [p.id, { available: true, ...histories[i] }])),
  });
}
