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
  const team = computeTeamClassement(individual);

  return NextResponse.json({
    individual: individual.map((e) => ({
      rank: e.rank,
      name: e.player.name,
      team: e.player.team,
      points: e.points,
      stage: e.stage,
      provisional: e.provisional,
    })),
    team,
  });
}
