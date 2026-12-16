import { clearColumn, setCellByHeader } from "./sheets";
import type { Player, RoundRow, SeatRow } from "./types";

/**
 * "Pari sur le vainqueur": each player may pick who they think will win the
 * Grande Finale. The pick is stored in a `bet` column of the Players tab
 * (the pick's player id), so it costs no extra Sheets read: Players is
 * already loaded on every request.
 */
const TAB = "Players";
const COLUMN = "bet";

type WithBet = Player & { bet?: string };

export const betOf = (p: Player) => ((p as WithBet).bet ?? "").trim();

export function betSettings(config: { bets_enabled?: string; bet_prize?: string }) {
  return {
    enabled: config.bets_enabled !== "false",
    prize: (config.bet_prize ?? "").trim(),
  };
}

/**
 * Bets close at the end of the Poules: as soon as every poule table has its
 * result, or once Tableau A/B (or the final) exist. Before the launch they
 * are open.
 */
export function betsLocked(rounds: RoundRow[], seats: SeatRow[]): boolean {
  if (rounds.some((r) => r.bracket !== "POULE")) return true;
  const pouleIds = new Set(rounds.filter((r) => r.bracket === "POULE").map((r) => r.round_id));
  if (pouleIds.size === 0) return false;
  const pouleSeats = seats.filter((s) => pouleIds.has(s.round_id));
  return pouleSeats.length > 0 && pouleSeats.every((s) => s.finish_rank.trim() !== "");
}

/** Id of the Grande Finale winner, once that result is in. */
export function tournamentWinnerId(rounds: RoundRow[], seats: SeatRow[]): string | null {
  const final = rounds.find((r) => r.bracket === "FINAL");
  if (!final) return null;
  const winner = seats.find((s) => s.round_id === final.round_id && s.finish_rank.trim() === "1");
  return winner?.player_id ?? null;
}

export type BetTally = {
  totalBets: number;
  picks: { id: string; name: string; team: string; count: number }[];
  winner: { id: string; name: string } | null;
  /** Players whose pick won — they leave with a lot. */
  winners: { id: string; name: string }[];
  /** Every bet: who picked whom (admin only). */
  votes: { voterId: string; voter: string; pickId: string; pick: string }[];
};

export function tallyBets(players: Player[], rounds: RoundRow[], seats: SeatRow[]): BetTally {
  const byId = new Map(players.map((p) => [p.id, p]));
  const counts = new Map<string, number>();
  let totalBets = 0;
  for (const p of players) {
    const pick = betOf(p);
    if (!pick || !byId.has(pick)) continue;
    totalBets++;
    counts.set(pick, (counts.get(pick) ?? 0) + 1);
  }
  const picks = [...counts.entries()]
    .map(([id, count]) => {
      const p = byId.get(id)!;
      return { id, name: p.name, team: p.team, count };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fr"));

  const votes = players
    .filter((p) => byId.has(betOf(p)))
    .map((p) => ({ voterId: p.id, voter: p.name, pickId: betOf(p), pick: byId.get(betOf(p))!.name }))
    .sort((a, b) => a.voter.localeCompare(b.voter, "fr", { numeric: true }));

  const winnerId = tournamentWinnerId(rounds, seats);
  const winnerPlayer = winnerId ? byId.get(winnerId) : undefined;
  return {
    totalBets,
    picks,
    votes,
    winner: winnerPlayer ? { id: winnerPlayer.id, name: winnerPlayer.name } : null,
    winners: winnerId
      ? players
          .filter((p) => betOf(p) === winnerId)
          .map((p) => ({ id: p.id, name: p.name }))
          .sort((a, b) => a.name.localeCompare(b.name, "fr"))
      : [],
  };
}

export async function setPlayerBet(row: { _row: number }, pickId: string) {
  await setCellByHeader(TAB, row._row, COLUMN, pickId);
}

/** Bets belong to one tournament: a reset clears them (players are kept). */
export async function clearBets() {
  await clearColumn(TAB, COLUMN);
}
