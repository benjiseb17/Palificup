import { NextResponse } from "next/server";
import { computeClassement, computeTeamClassement, planBrackets } from "@/lib/scoring";
import { loadTournamentData } from "@/lib/tournament";

export async function GET() {
  const {
    players,
    rounds,
    seats,
    finalSeats,
    tableTargets,
    qualifierTargets,
    repechageEnabled,
    pouleQualifiers,
    bRepechageCount,
  } = await loadTournamentData();
  const plan = planBrackets(rounds, seats, {
    tableTargets,
    qualifierTargets,
    finalSeats,
    repechageEnabled,
    bRepechageCount,
  });
  const individual = computeClassement(
    players,
    rounds,
    seats,
    repechageEnabled,
    pouleQualifiers,
    qualifierTargets,
    plan
  );
  // Only players whose result is final are shown: those knocked out for good,
  // and everyone once the tournament is over. Players still in play (whose
  // points can still change) appear when they're eliminated. Ranks are kept
  // from the full computation, so an eliminated player's rank already
  // accounts for everyone still ahead of them.
  const settled = individual.filter((e) => !e.provisional);
  const team = computeTeamClassement(settled);

  return NextResponse.json(
    {
      individual: settled.map((e) => ({
        rank: e.rank,
        name: e.player.name,
        team: e.player.team,
        points: e.points,
        stage: e.stage,
        provisional: e.provisional,
      })),
      team,
    },
    {
      // Same answer for everyone and polled by every open classement page:
      // let the CDN serve it for a few seconds instead of recomputing it
      // (and re-reading the sheet) for each visitor.
      headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=10" },
    }
  );
}
