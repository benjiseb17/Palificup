import {
  groupIntoTables,
  parseRoundId,
  planTableSizes,
  rankedSeats,
  stageLabel,
  type RRow,
  type SRow,
  type TableState,
} from "./bracket";
import {
  bracketBudget,
  qualifiersForRound,
  targetForRound,
  type QualifierTargets,
  type TableTargets,
} from "./tournament";
import type { Player } from "./types";

/**
 * Points for being knocked out of a Tableau A/B round, strictly by the
 * round's name (the official Palificup grid): Quart A 30, Demi A 50,
 * Quart repêchage 10, Demi repêchage 40, Finale repêchage 50. A "Finale A"
 * only exists with a very large field: it's worth the same as the Demi A.
 */
const STAGE_POINTS = {
  A: { quart: 30, demi: 50, finale: 50 },
  B: { quart: 10, demi: 40, finale: 50 },
};
export const FLOOR_POINTS = 10;
const FLOOR = FLOOR_POINTS;

/** Grande Finale: points for losing it, depending on which bracket the player came from. */
const FINALIST_POINTS = { A: 70, B: 90 };
const WINNER_POINTS = { A: 150, B: 170 };

/** gen 1 = Quart, 2 = Demi, 3+ = Finale (same naming as the tables). */
function stagePoints(bracket: "A" | "B", gen: number): number {
  const grid = STAGE_POINTS[bracket];
  return gen <= 1 ? grid.quart : gen === 2 ? grid.demi : grid.finale;
}

/**
 * The elimination ladder is counted back from each bracket's LAST round, so
 * a round's points depend on how many rounds the bracket will have in total.
 * Reading that off the rounds generated so far made the points shift every
 * time a new round appeared (Quart A losers: 50 pts, then 30 once the Demi
 * existed...) — only right once the bracket was over. The plan below instead
 * projects, from the configuration and the tables already generated, how
 * many rounds each bracket will really have, so a round's points are the
 * same from the moment it is played to the end of the tournament.
 */
export type BracketPlan = { A: number; B: number };

export type PlanConfig = {
  tableTargets: TableTargets;
  qualifierTargets: QualifierTargets;
  finalSeats: number;
  repechageEnabled: boolean;
  bRepechageCount: number;
};

const MAX_PLANNED_GENS = 12;

function projectLastGen(
  bracket: "A" | "B",
  allTables: TableState[],
  cfg: PlanConfig
): number {
  const own = allTables.filter((t) => t.round.bracket === bracket);
  if (own.length === 0) return 0;
  const gens = own.map((t) => parseRoundId(t.round.round_id).gen);
  const actualLast = Math.max(...gens);
  // Once the Grande Finale exists, both brackets have stopped for good.
  if (allTables.some((t) => t.round.bracket === "FINAL")) return actualLast;

  const budget = bracketBudget(bracket, cfg.finalSeats, cfg.repechageEnabled, cfg.bRepechageCount);
  const qualifiedFrom = (gen: number, sizes: number[]) =>
    sizes.reduce(
      (sum, size) => sum + Math.min(qualifiersForRound(cfg.qualifierTargets, bracket, gen), size),
      0
    );

  let gen = actualLast;
  let qualified = qualifiedFrom(
    gen,
    own.filter((t) => parseRoundId(t.round.round_id).gen === gen).map((t) => t.seats.length)
  );
  while (qualified > budget && gen < MAX_PLANNED_GENS) {
    const nextGen = gen + 1;
    const nextSizes = planTableSizes(qualified, targetForRound(cfg.tableTargets, bracket, nextGen));
    const nextQualified = qualifiedFrom(nextGen, nextSizes);
    if (nextQualified >= qualified) break; // never shrinks: the admin's preview already warns about it
    gen = nextGen;
    qualified = nextQualified;
  }
  return gen;
}

/** Projects the last round (gen) of Tableau A and Tableau B from what exists + the config. */
export function planBrackets(rounds: RRow[], seats: SRow[], cfg: PlanConfig): BracketPlan {
  const tables = [...groupIntoTables(rounds, seats).values()];
  return { A: projectLastGen("A", tables, cfg), B: projectLastGen("B", tables, cfg) };
}

/** Points for being knocked out at `gen` of `bracket`, given the bracket's projected length. */
export function pointsForEliminationAt(
  bracket: "A" | "B",
  gen: number,
  plan: BracketPlan
): number {
  // Strictly by the round's name; the plan is only used to know whether a
  // bracket has a round after this one (see computeClassement).
  void plan;
  return stagePoints(bracket, gen);
}

export type ClassementEntry = {
  player: Player;
  points: number;
  stage: string;
  rank: number;
  /**
   * True while the player is still in the running: `points` is then what they
   * already have locked in (what they'd keep if they were knocked out right
   * now), and can only go up from there.
   */
  provisional: boolean;
};

type Result = { playerId: string; points: number; stage: string; provisional: boolean };

/**
 * Live classement. Every player already placed in a table gets a score at
 * all times: final points once they're out, and while they're still in the
 * running, the points they're guaranteed to keep — what they'd get if they
 * lost the table they are about to play (or have just won their way out of).
 * Winning only ever raises that figure, and a round's points no longer move
 * when the next round gets generated (see `BracketPlan`).
 */
export function computeClassement(
  players: Player[],
  rounds: RRow[],
  seats: SRow[],
  repechageEnabled: boolean,
  pouleQualifiers: number,
  qualifierTargets: QualifierTargets,
  plan: BracketPlan
): ClassementEntry[] {
  const tables = groupIntoTables(rounds, seats);
  const finalTable = [...tables.values()].find(
    (t) => t.round.bracket === "FINAL"
  );

  const results: Result[] = [];

  if (finalTable) {
    const finalComplete = finalTable.seats.every((s) => s.finish_rank !== "");
    const finalists = finalComplete ? rankedSeats(finalTable) : finalTable.seats;
    finalists.forEach((seat) => {
      const from = seat.from_round_id.startsWith("B") ? "B" : "A";
      const won = finalComplete && seat.finish_rank === "1";
      const suffix = from === "B" ? " (repêchage)" : "";
      results.push({
        playerId: seat.player_id,
        points: won ? WINNER_POINTS[from] : FINALIST_POINTS[from],
        stage: !finalComplete
          ? "Grande Finale"
          : won
            ? `Vainqueur${suffix}`
            : `Finaliste${suffix}`,
        provisional: !finalComplete,
      });
    });
  }

  const finalPlayerIds = new Set(results.map((r) => r.playerId));

  if (!repechageEnabled) {
    for (const t of tables.values()) {
      if (t.round.bracket !== "POULE") continue;
      if (!t.seats.every((s) => s.finish_rank !== "")) continue;
      rankedSeats(t).forEach((seat, idx) => {
        if (idx < pouleQualifiers) return; // qualifies for Tableau A, scored elsewhere
        results.push({ playerId: seat.player_id, points: FLOOR, stage: "Poules", provisional: false });
      });
    }
  }

  for (const t of tables.values()) {
    const parsed = parseRoundId(t.round.round_id);
    if (parsed.bracket !== "A" && parsed.bracket !== "B") continue;
    const bracket = parsed.bracket;
    const hereIfOut = pointsForEliminationAt(bracket, parsed.gen, plan);

    if (!t.seats.every((s) => s.finish_rank !== "")) {
      // Table not played yet: everyone seated here is guaranteed at least
      // what losing here pays.
      t.seats.forEach((seat) => {
        results.push({
          playerId: seat.player_id,
          points: hereIfOut,
          stage: t.round.stage,
          provisional: true,
        });
      });
      continue;
    }

    const qualifiersPerRound = qualifiersForRound(qualifierTargets, bracket, parsed.gen);
    rankedSeats(t).forEach((seat, idx) => {
      if (finalPlayerIds.has(seat.player_id)) return; // already scored via the Grand Final
      const advances = idx + 1 <= qualifiersPerRound;
      if (!advances) {
        results.push({
          playerId: seat.player_id,
          points: hereIfOut,
          stage: t.round.stage,
          provisional: false,
        });
        return;
      }
      // Advancing: the next round may not be generated yet, but they've
      // already locked in what losing there (or the Grande Finale) pays.
      if (parsed.gen < plan[bracket]) {
        results.push({
          playerId: seat.player_id,
          points: pointsForEliminationAt(bracket, parsed.gen + 1, plan),
          stage: stageLabel(bracket, parsed.gen + 1),
          provisional: true,
        });
      } else {
        results.push({
          playerId: seat.player_id,
          points: FINALIST_POINTS[bracket],
          stage: "Grande Finale",
          provisional: true,
        });
      }
    });
  }

  // Best result wins; on a tie a settled result beats a provisional one.
  const byPlayer = new Map<string, Result>();
  results.forEach((r) => {
    const existing = byPlayer.get(r.playerId);
    if (
      !existing ||
      r.points > existing.points ||
      (r.points === existing.points && existing.provisional && !r.provisional)
    ) {
      byPlayer.set(r.playerId, r);
    }
  });

  const entries = players
    .filter((p) => byPlayer.has(p.id))
    .map((p) => {
      const r = byPlayer.get(p.id)!;
      return { player: p, points: r.points, stage: r.stage, provisional: r.provisional };
    });

  entries.sort((a, b) => b.points - a.points);

  let rank = 0;
  let lastPoints: number | null = null;
  const withRank: ClassementEntry[] = entries.map((e, idx) => {
    if (e.points !== lastPoints) {
      rank = idx + 1;
      lastPoints = e.points;
    }
    return { ...e, rank };
  });

  return withRank;
}

export type TeamClassementEntry = {
  team: string;
  points: number;
  rank: number;
};

export function computeTeamClassement(
  individual: ClassementEntry[]
): TeamClassementEntry[] {
  const byTeam = new Map<string, number>();
  individual.forEach((e) => {
    const team = e.player.team?.trim();
    if (!team) return;
    byTeam.set(team, (byTeam.get(team) ?? 0) + e.points);
  });
  const entries = [...byTeam.entries()]
    .map(([team, points]) => ({ team, points }))
    .sort((a, b) => b.points - a.points);

  let rank = 0;
  let lastPoints: number | null = null;
  return entries.map((e, idx) => {
    if (e.points !== lastPoints) {
      rank = idx + 1;
      lastPoints = e.points;
    }
    return { ...e, rank };
  });
}
