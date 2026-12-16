import { NextResponse } from "next/server";
import { betSettings, betsLocked, tallyBets } from "@/lib/bets";
import { loadTournamentData } from "@/lib/tournament";

/** Public "tableau des paris": how many players picked each potential winner. */
export async function GET() {
  const { players, rounds, seats, config } = await loadTournamentData();
  const tally = tallyBets(players, rounds, seats);
  return NextResponse.json(
    {
      ...betSettings(config),
      locked: betsLocked(rounds, seats),
      totalPlayers: players.length,
      totalBets: tally.totalBets,
      picks: tally.picks.map(({ name, team, count, id }) => ({
        name,
        team,
        count,
        isWinner: tally.winner?.id === id,
      })),
      winner: tally.winner?.name ?? null,
      winners: tally.winners.map((w) => w.name),
    },
    { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=10" } }
  );
}
