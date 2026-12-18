import { NextResponse } from "next/server";
import {
  getBracketState,
  groupIntoTables,
  isTableComplete,
  parseRoundId,
  rankedSeats,
  type TableState,
} from "@/lib/bracket";
import { betSettings, betsLocked, tallyBets } from "@/lib/bets";
import { lateJoinOptions } from "@/lib/lateJoin";
import { playersForDraw } from "@/lib/players";
import { isAdmin } from "@/lib/session";
import { loadTournamentData, qualifiersForRound } from "@/lib/tournament";

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const {
    players,
    rounds,
    seats,
    config,
    finalSeats,
    repechageEnabled,
    bRepechageCount,
    qualifierTargets,
    tableTargets,
  } = await loadTournamentData();
  const nameById = new Map(players.map((p) => [p.id, p.name]));
  const aBudget = repechageEnabled ? finalSeats - bRepechageCount : finalSeats;
  const tables = groupIntoTables(rounds, seats);

  const pouleTables = [...tables.values()].filter(
    (t) => t.round.bracket === "POULE"
  );
  const aTables = [...tables.values()].filter((t) => t.round.bracket === "A");
  const bTables = [...tables.values()].filter((t) => t.round.bracket === "B");
  const finalTable = [...tables.values()].find((t) => t.round.bracket === "FINAL");

  const genOf = (list: TableState[]) =>
    list.length > 0 ? Math.max(...list.map((t) => parseRoundId(t.round.round_id).gen)) : 1;

  const pouleDone = pouleTables.length > 0 && pouleTables.every(isTableComplete);
  const aState =
    aTables.length > 0
      ? getBracketState(aTables, aBudget, qualifiersForRound(qualifierTargets, "A", genOf(aTables)))
      : null;
  const bState =
    repechageEnabled && bTables.length > 0
      ? getBracketState(
          bTables,
          bRepechageCount,
          qualifiersForRound(qualifierTargets, "B", genOf(bTables))
        )
      : null;

  // Tables whose result already fed a later round (a correction won't propagate).
  const feedsNextRound = new Set(seats.map((s) => s.from_round_id).filter(Boolean));
  const summarize = (list: TableState[]) =>
    list
      .map((t) => ({
        round_id: t.round.round_id,
        stage: t.round.stage,
        table_number: Number(t.round.table_number) || 0,
        gen: parseRoundId(t.round.round_id).gen,
        seatCount: t.seats.length,
        complete: isTableComplete(t),
        hasDownstream: feedsNextRound.has(t.round.round_id),
        seats: rankedSeats(t).map((s) => ({
          player_id: s.player_id,
          name: nameById.get(s.player_id) ?? "?",
          finish_rank: s.finish_rank,
        })),
      }))
      .sort((a, b) => a.gen - b.gen || a.table_number - b.table_number);

  return NextResponse.json({
    config,
    playerCount: players.length,
    // Players the draw will actually seat (only those pointés présents once
    // the Players tab has a `present` column).
    drawCount: playersForDraw(players).players.length,
    hasPresenceColumn: playersForDraw(players).hasPresenceColumn,
    tournamentStarted: rounds.length > 0,
    lateJoin: lateJoinOptions(players, rounds, seats),
    bets: (() => {
      const t = tallyBets(players, rounds, seats);
      return {
        ...betSettings(config),
        votes: t.votes,
        players: players
          .map((p) => ({ id: p.id, name: p.name }))
          .sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true })),
        locked: betsLocked(rounds, seats),
        totalBets: t.totalBets,
        top: t.picks.map((p) => ({ id: p.id, name: p.name, count: p.count })),
        winner: t.winner?.name ?? null,
        winners: t.winners.map((w) => w.name),
      };
    })(),
    demoMode: process.env.DEMO_MODE === "1",
    repechageEnabled,
    tableTargets,
    qualifierTargets,
    poules: { tables: summarize(pouleTables), done: pouleDone },
    bracketA: aState
      ? { status: aState.status, tables: summarize(aTables) }
      : { status: pouleDone ? "not-generated" : "waiting-poules", tables: [] },
    bracketB: !repechageEnabled
      ? { status: "disabled", tables: [] }
      : bState
        ? { status: bState.status, tables: summarize(bTables) }
        : { status: pouleDone ? "not-generated" : "waiting-poules", tables: [] },
    final: finalTable
      ? {
          exists: true,
          complete: isTableComplete(finalTable),
          seatCount: finalTable.seats.length,
          table: summarize([finalTable])[0],
        }
      : { exists: false },
  });
}
