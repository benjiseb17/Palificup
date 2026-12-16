import { NextResponse } from "next/server";
import { betOf, betSettings, betsLocked, tournamentWinnerId } from "@/lib/bets";
import { findPlayerById, isMarkedPresent, listTeams, playersForDraw } from "@/lib/players";
import { getPlayerView } from "@/lib/playerView";
import { getPlayerSession } from "@/lib/session";
import { loadTournamentData } from "@/lib/tournament";

/** Team changes are self-service only through the end of the Poules stage. */
function teamsLocked(rounds: { bracket: string }[]) {
  return rounds.some((r) => r.bracket === "A" || r.bracket === "B");
}

export async function GET() {
  const playerId = await getPlayerSession();
  if (!playerId) {
    return NextResponse.json({ error: "not-authenticated" }, { status: 401 });
  }
  const player = await findPlayerById(playerId);
  if (!player) {
    return NextResponse.json({ error: "not-authenticated" }, { status: 401 });
  }

  const {
    players,
    rounds,
    seats,
    finalSeats,
    repechageEnabled,
    pouleQualifiers,
    bRepechageCount,
    qualifierTargets,
    tableTargets,
    config,
  } = await loadTournamentData();
  const computedView = getPlayerView(
    playerId,
    players,
    rounds,
    seats,
    finalSeats,
    repechageEnabled,
    pouleQualifiers,
    bRepechageCount,
    qualifierTargets,
    tableTargets
  );

  // Tournament drawn but this player has no seat: they weren't part of the
  // draw — most likely not pointé présent at the welcome desk.
  const view =
    computedView.status === "not-started" && rounds.length > 0
      ? {
          status: "not-drawn" as const,
          notCheckedIn: playersForDraw(players).hasPresenceColumn && !isMarkedPresent(player),
        }
      : computedView;

  const locked = betsLocked(rounds, seats);
  const pickId = betOf(player);
  const pick = pickId ? players.find((p) => p.id === pickId) : undefined;
  const winnerId = tournamentWinnerId(rounds, seats);

  return NextResponse.json({
    player,
    bet: {
      ...betSettings(config),
      pick: pick ? { id: pick.id, name: pick.name } : null,
      locked,
      outcome: !winnerId || !pick ? null : pick.id === winnerId ? "won" : "lost",
      // The full list is only needed while a pick can still be made.
      candidates: locked || !betSettings(config).enabled
        ? []
        : players
            .map((p) => ({ id: p.id, name: p.name, team: p.team }))
            .sort((a, b) => a.name.localeCompare(b.name, "fr")),
    },
    view,
    teamChangeLocked: teamsLocked(rounds),
    availableTeams: listTeams(players),
  });
}
