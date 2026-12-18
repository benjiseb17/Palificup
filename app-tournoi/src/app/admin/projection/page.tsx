"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import AdminGate from "@/components/AdminGate";
import PodiumShow, { type PodiumEntry } from "@/components/PodiumShow";
import SiteHeader from "@/components/SiteHeader";
import { poulePreview } from "@/lib/bracket";

type ProjSeat = { player_id: string; name: string; finish_rank: string };
type ProjTable = {
  round_id: string;
  bracket: string;
  stage: string;
  table_number: number;
  complete: boolean;
  qualifiers: number;
  seats: ProjSeat[];
};
type StatusResponse = {
  playerCount: number;
  drawCount: number;
  hasPresenceColumn: boolean;
  tournamentStarted: boolean;
  tableTargets: { poules: number };
  repechageEnabled: boolean;
  config: { status?: string };
  poules: { done: boolean };
  bracketA: { status: string };
  bracketB: { status: string };
  final: {
    exists: boolean;
    complete?: boolean;
    table?: { seats: { player_id: string; name: string; finish_rank: string }[] };
  };
};

const fetcher = (url: string) =>
  fetch(url).then(async (r) => {
    if (!r.ok) {
      const e = new Error("unauthorized") as Error & { status?: number };
      e.status = r.status;
      throw e;
    }
    return r.json();
  });

// Deceleration curve for the shuffle: fast at first, slowing down like a
// wheel coming to a stop, before the final tick reveals the real draw.
const SHUFFLE_DELAYS = [70, 80, 90, 100, 120, 140, 170, 200, 240, 290, 350, 420];

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function AdminProjectionPage() {
  const { data, error, mutate } = useSWR<{ tables: ProjTable[] }>(
    "/api/admin/projection",
    fetcher,
    { refreshInterval: 6000 }
  );
  const { data: status, mutate: mutateStatus } = useSWR<StatusResponse>(
    "/api/admin/status",
    fetcher,
    { refreshInterval: 6000 }
  );
  const unauthorized = (error as { status?: number } | undefined)?.status === 401;
  const [autoReveal, setAutoReveal] = useState(false);
  const finalDone = Boolean(status?.final.exists && status.final.complete);
  // Once the Grande Finale has its result, the podium takes over the screen
  // (it can be closed to look at the tables again).
  const [podiumClosed, setPodiumClosed] = useState(false);
  const { data: classement } = useSWR<{ individual: { name: string; team: string; points: number }[] }>(
    finalDone ? "/api/classement" : null,
    fetcher
  );
  const top5 = finalDone && status?.final.table && classement ? podiumTop5(status.final.table.seats, classement.individual) : null;

  return (
    <>
      <AdminGate authorized={!unauthorized} onSuccess={() => mutate()} />
      {!unauthorized && top5 && !podiumClosed && (
        <PodiumShow top={top5} onClose={() => setPodiumClosed(true)} />
      )}
      {!unauthorized && (
        <>
          <SiteHeader
            subtitle="Projection des tables"
            right={
              <Link
                href="/admin"
                className="text-sm font-semibold text-orange-label underline underline-offset-2"
              >
                ← Dashboard
              </Link>
            }
          />
          <main className="flex flex-1 flex-col px-4 py-6 w-full">
            {!data || !status ? (
              <p className="text-caramel">Chargement…</p>
            ) : !status.tournamentStarted ? (
              <StartTournament
                status={status}
                onStarted={() => {
                  setAutoReveal(true);
                  mutate();
                  mutateStatus();
                }}
              />
            ) : (
              <>
                {top5 && podiumClosed && (
                  <div className="mb-4 flex justify-center">
                    <button
                      onClick={() => setPodiumClosed(false)}
                      className="rounded-lg bg-gold px-6 py-3 text-lg font-bold text-ink hover:opacity-90"
                    >
                      🏆 Afficher le podium
                    </button>
                  </div>
                )}
                <NextStepBar
                  status={status}
                  onDone={(reveal) => {
                    if (reveal) setAutoReveal(true);
                    mutate();
                    mutateStatus();
                  }}
                />
                <Content
                tables={data.tables}
                autoReveal={autoReveal}
                onAutoRevealed={() => setAutoReveal(false)}
              />
              </>
            )}
          </main>
        </>
      )}
    </>
  );
}

/** Shown before the tournament exists yet — same action as the admin
 * dashboard's "Lancer le tournoi", so the whole reveal can happen from the
 * projector screen without switching pages. */
function StartTournament({
  status,
  onStarted,
}: {
  status: StatusResponse;
  onStarted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/start", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Erreur.");
        return;
      }
      onStarted();
    } catch {
      setErrorMsg("Impossible de contacter le serveur.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-20 text-center">
      <p className="text-lg font-semibold text-ink">
        {status.hasPresenceColumn
          ? `${status.drawCount} joueurs présents`
          : `${status.playerCount} joueurs inscrits`}
        {status.drawCount >= 4 && (
          <span className="mt-1 block text-sm font-normal text-caramel">
            {poulePreview(status.drawCount, status.tableTargets.poules)}
          </span>
        )}
      </p>
      <button
        onClick={start}
        disabled={busy || status.drawCount < 4}
        className="rounded-lg bg-accent hover:bg-[#c94400] disabled:opacity-50 px-6 py-4 text-lg font-bold text-white"
      >
        {busy ? "…" : "🎲 Lancer le tournoi"}
      </button>
      {status.drawCount < 4 && (
        <p className="text-bad text-sm font-medium">
          Il faut au moins 4 joueurs pour lancer le tournoi.
        </p>
      )}
      {errorMsg && <p className="text-bad text-sm font-medium">{errorMsg}</p>}
    </div>
  );
}

/**
 * The real table assignments never change during the animation — they're
 * already decided server-side. This just dramatizes the reveal: shuffle
 * random names into every slot a few times, slowing down, then land on the
 * true draw on the last tick.
 */
function Content({
  tables,
  autoReveal,
  onAutoRevealed,
}: {
  tables: ProjTable[];
  autoReveal: boolean;
  onAutoRevealed: () => void;
}) {
  const [phase, setPhase] = useState<"idle" | "shuffling">("idle");
  const [frozenTables, setFrozenTables] = useState<ProjTable[] | null>(null);
  const [shuffledNames, setShuffledNames] = useState<string[] | null>(null);
  const [tick, setTick] = useState(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  function launchDraw() {
    if (phase !== "idle" || tables.length === 0) return;
    const snapshot = tables;
    const allNames = snapshot.flatMap((t) => t.seats.map((s) => s.name));
    setFrozenTables(snapshot);
    setPhase("shuffling");

    let i = 0;
    const step = () => {
      const isLast = i === SHUFFLE_DELAYS.length - 1;
      setShuffledNames(isLast ? null : shuffled(allNames));
      setTick((t) => t + 1);
      if (!isLast) {
        i++;
        timeoutRef.current = setTimeout(step, SHUFFLE_DELAYS[i]);
      } else {
        timeoutRef.current = setTimeout(() => {
          setPhase("idle");
          setFrozenTables(null);
        }, 700);
      }
    };
    timeoutRef.current = setTimeout(step, SHUFFLE_DELAYS[0]);
  }

  // Right after "Lancer le tournoi" generates the Poules, reveal them the
  // same dramatic way instead of just popping the grid in silently. Deferred
  // a tick so the state updates happen outside the effect body itself.
  useEffect(() => {
    if (!(autoReveal && phase === "idle" && tables.length > 0)) return;
    const t = setTimeout(() => {
      launchDraw();
      onAutoRevealed();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoReveal, tables, phase]);

  const displayTables = frozenTables ?? tables;
  if (displayTables.length === 0) {
    return <p className="text-caramel">Aucune table en cours.</p>;
  }

  const stages = [...new Set(displayTables.map((t) => t.stage))].join(" · ");
  const doneCount = displayTables.filter((t) => t.complete).length;

  const cards = displayTables.reduce<
    { table: ProjTable; entries: { name: string; qualified: boolean }[] }[]
  >((acc, t) => {
    const seatCount = t.seats.length;
    const cursor = acc.reduce((sum, c) => sum + c.entries.length, 0);
    const entries = shuffledNames
      ? shuffledNames.slice(cursor, cursor + seatCount).map((name) => ({ name, qualified: false }))
      : t.seats.map((s) => ({
          name: s.name,
          qualified: t.complete && s.finish_rank !== "" && Number(s.finish_rank) <= t.qualifiers,
        }));
    return [...acc, { table: t, entries }];
  }, []);

  // Tableau A and Tableau B are two different brackets running in parallel —
  // each gets its own row(s) and a clear heading, instead of their tables
  // flowing together into the same grid rows (confusing once few tables are
  // left, e.g. 2 from each bracket landing side by side on one line).
  const bracketOrder = [...new Set(cards.map((c) => c.table.bracket))];
  const showBracketHeaders = bracketOrder.length > 1;
  const groups = bracketOrder.map((bracket) => ({
    bracket,
    cards: cards.filter((c) => c.table.bracket === bracket),
  }));

  return (
    <>
      <p className="text-caramel text-sm mb-4">
        {phase === "shuffling" ? (
          <span className="font-bold text-accent">🎲 Tirage au sort en cours…</span>
        ) : (
          <>
            {stages} — {doneCount}/{displayTables.length} table
            {displayTables.length > 1 ? "s" : ""} rendue{doneCount > 1 ? "s" : ""}
          </>
        )}
      </p>
      <div className="flex flex-col gap-6">
        {groups.map(({ bracket, cards: groupCards }) => (
          <div key={bracket}>
            {showBracketHeaders && (
              <div className="flex items-center gap-3 mb-3">
                <h2 className="whitespace-nowrap text-sm font-black uppercase tracking-widest text-accent">
                  {bracket === "A" ? "Tableau A" : "Tableau B (repêchage)"}
                </h2>
                <div className="h-[3px] flex-1 rounded bg-accent/30" />
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {groupCards.map(({ table: t, entries }) => (
                <div
                  key={t.round_id}
                  className={`rounded-xl border p-3 transition-colors ${
                    phase === "shuffling"
                      ? "border-accent bg-cream-alt"
                      : t.complete
                        ? "border-good bg-good/10"
                        : "border-separator bg-cream-alt"
                  }`}
                >
                  <p className="text-[11px] font-bold uppercase tracking-widest text-orange-label mb-0.5">
                    {t.stage}
                  </p>
                  <p className="font-extrabold text-ink mb-2">Table {t.table_number}</p>
                  <ul className="flex flex-col gap-0.5">
                    {entries.map(({ name, qualified }, idx) => (
                      <li
                        key={idx}
                        className={`text-sm leading-snug ${
                          qualified ? "font-extrabold text-gold" : "text-ink"
                        }`}
                      >
                        <span
                          key={tick}
                          className="inline-block animate-[slot-flip_0.22s_ease-out]"
                        >
                          {qualified ? "⭐ " : ""}
                          {name}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * As soon as a round is over, offers the next step right on the projection
 * screen (same actions as the dashboard), so the whole tournament can be run
 * from here. New tables are revealed with the shuffle animation.
 */
function NextStepBar({
  status,
  onDone,
}: {
  status: StatusResponse;
  onDone: (reveal: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { poules, bracketA, bracketB, final, repechageEnabled } = status;
  // Everything that is ready, generated in one click (Tableau A and B together).
  const steps: { url: string; body?: unknown }[] = [];
  if (poules.done && bracketA.status === "not-generated") {
    steps.push({ url: "/api/admin/generate-from-poules" });
  }
  if (bracketA.status === "ready-to-advance") steps.push({ url: "/api/admin/advance", body: { bracket: "A" } });
  if (repechageEnabled && bracketB.status === "ready-to-advance") {
    steps.push({ url: "/api/admin/advance", body: { bracket: "B" } });
  }
  if (bracketA.status === "done" && (!repechageEnabled || bracketB.status === "done") && !final.exists) {
    steps.push({ url: "/api/admin/finalize" });
  }
  const canFinish = final.exists && final.complete && status.config.status !== "finished";
  const isFinal = steps.length === 1 && steps[0].url === "/api/admin/finalize";

  if (steps.length === 0 && !canFinish) return null;

  async function post(url: string, body?: unknown) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "Erreur.");
  }

  async function run(list: { url: string; body?: unknown }[], confirmText: string, reveal: boolean) {
    if (!confirm(confirmText)) return;
    setBusy(true);
    setError(null);
    try {
      for (const step of list) await post(step.url, step.body);
      onDone(reveal);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de contacter le serveur.");
      onDone(false);
    } finally {
      setBusy(false);
    }
  }

  const label = isFinal ? "🏆 Générer la Grande Finale" : "🎲 Générer le tour suivant";

  return (
    <div className="mb-5 flex flex-col items-center gap-2 rounded-xl border-2 border-accent/50 bg-cream-alt px-4 py-3">
      <p className="text-sm font-semibold text-caramel">{canFinish ? "Grande Finale jouée ✅" : "Tour terminé ✅"}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {steps.length > 0 && (
          <button
            onClick={() => run(steps, isFinal ? "Générer la Grande Finale ?" : "Générer le tour suivant ?", true)}
            disabled={busy}
            className="rounded-lg bg-accent px-6 py-3 text-lg font-bold text-white hover:bg-[#c94400] disabled:opacity-50"
          >
            {busy ? "…" : label}
          </button>
        )}
        {canFinish && (
          <button
            onClick={() => run([{ url: "/api/admin/finish" }], "Clôturer le tournoi ?", false)}
            disabled={busy}
            className="rounded-lg bg-good px-6 py-3 text-lg font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "…" : "🏁 Clôturer le tournoi"}
          </button>
        )}
      </div>
      {error && <p className="text-sm font-medium text-bad">{error}</p>}
    </div>
  );
}

/**
 * Top 5 of the tournament: the Grande Finale's own finishing order first
 * (1st, 2nd, 3rd… as entered), then, if the final had fewer than 5 players,
 * the best of the others by classement points.
 */
function podiumTop5(
  finalSeats: { player_id: string; name: string; finish_rank: string }[],
  classement: { name: string; team: string; points: number }[]
): PodiumEntry[] {
  const byName = new Map(classement.map((e) => [e.name, e]));
  const finalists = [...finalSeats]
    .sort((a, b) => Number(a.finish_rank || 99) - Number(b.finish_rank || 99))
    .map((s) => ({ name: s.name, team: byName.get(s.name)?.team ?? "", points: byName.get(s.name)?.points ?? null }));
  const finalistNames = new Set(finalists.map((f) => f.name));
  const others = classement
    .filter((e) => !finalistNames.has(e.name))
    .map((e) => ({ name: e.name, team: e.team, points: e.points }));
  return [...finalists, ...others].slice(0, 5);
}
