"use client";

import { useState, useSyncExternalStore } from "react";

export type PodiumEntry = { name: string; team: string; points: number | null };

/** Perudo die face: pips laid out on a 3×3 grid. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
const DIE_COLORS = ["#E85500", "#1565C0", "#2E7D32", "#D32F2F", "#6A1B9A", "#E6AC00"];

function Die({ value, color, size }: { value: number; color: string; size: number }) {
  return (
    <div
      className="grid grid-cols-3 grid-rows-3 rounded-[22%] shadow-lg"
      style={{ width: size, height: size, background: color, padding: size * 0.14, gap: size * 0.04 }}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className="m-auto rounded-full"
          style={{
            width: size * 0.17,
            height: size * 0.17,
            background: PIPS[value].includes(i) ? "#fff" : "transparent",
          }}
        />
      ))}
    </div>
  );
}

type FallingDie = { left: number; size: number; value: number; color: string; dur: number; delay: number; drift: number; spin: number };
type BurstDie = { dx: number; dy: number; size: number; value: number; color: string; spin: number };
type Burst = { x: number; y: number; delay: number; dice: BurstDie[] };

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

function makeEffects(): { falling: FallingDie[]; bursts: Burst[] } {
  const falling = Array.from({ length: 34 }, () => ({
    left: rand(0, 100),
    size: rand(22, 48),
    value: Math.ceil(rand(0, 6)) || 1,
    color: pick(DIE_COLORS),
    dur: rand(4.5, 8.5),
    delay: rand(0, 6),
    drift: rand(-12, 12),
    spin: rand(-720, 720),
  }));
  const bursts = Array.from({ length: 6 }, (_, b) => ({
    x: [22, 78, 50, 32, 68, 50][b],
    y: [30, 26, 18, 40, 38, 30][b],
    delay: b * 0.9,
    dice: Array.from({ length: 14 }, (_, i) => {
      const angle = (i / 14) * Math.PI * 2 + rand(-0.2, 0.2);
      const dist = rand(14, 26);
      return {
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 6,
        size: rand(18, 34),
        value: Math.ceil(rand(0, 6)) || 1,
        color: pick(DIE_COLORS),
        spin: rand(-540, 540),
      };
    }),
  }));
  return { falling, bursts };
}

// Reveal order: 5th, 4th, then the podium 3rd → 2nd → 1st, then the dice.
const T = { fifth: 0.4, fourth: 1.4, third: 2.6, second: 4.0, first: 5.6, party: 7.2 };

/**
 * End-of-tournament show for the projection screen: top 5 revealed one by
 * one, a rising podium, then dice raining down and bursting like fireworks.
 * Pure CSS animations (keyframes in globals.css); "Rejouer" remounts it.
 */
export default function PodiumShow({ top, onClose }: { top: PodiumEntry[]; onClose: () => void }) {
  const [run, setRun] = useState(0);
  // The dice are random: render on the client only, never server-side.
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  if (!isClient) return null;
  return <Scene key={run} top={top} onReplay={() => setRun((r) => r + 1)} onClose={onClose} />;
}

function Scene({ top, onReplay, onClose }: { top: PodiumEntry[]; onReplay: () => void; onClose: () => void }) {
  const [{ falling, bursts }] = useState(makeEffects);
  const [first, second, third, fourth, fifth] = top;

  return (
    <div className="fixed inset-0 z-40 overflow-hidden bg-gradient-to-b from-[#2a1000] via-[#4a1d00] to-[#1a0800] text-white">
      {/* dice rain */}
      {falling.map((d, i) => (
        <div
          key={`f${i}`}
          className="pointer-events-none absolute top-0"
          style={{
            left: `${d.left}%`,
            opacity: 0,
            ["--drift" as string]: `${d.drift}vw`,
            ["--spin" as string]: `${d.spin}deg`,
            animation: `dice-fall ${d.dur}s linear ${T.party + d.delay}s infinite`,
          }}
        >
          <Die value={d.value} color={d.color} size={d.size} />
        </div>
      ))}

      {/* fireworks of dice */}
      {bursts.map((b, bi) => (
        <div key={`b${bi}`} className="pointer-events-none absolute" style={{ left: `${b.x}%`, top: `${b.y}%` }}>
          <div
            className="absolute -left-16 -top-16 h-32 w-32 rounded-full"
            style={{
              opacity: 0,
              background: "radial-gradient(circle, rgba(255,214,120,0.95), rgba(232,85,0,0) 70%)",
              animation: `flash 5.4s ease-out ${T.party + b.delay}s infinite`,
            }}
          />
          {b.dice.map((d, di) => (
            <div
              key={di}
              className="absolute"
              style={{
                opacity: 0,
                ["--dx" as string]: `${d.dx}vw`,
                ["--dy" as string]: `${d.dy}vh`,
                ["--spin" as string]: `${d.spin}deg`,
                animation: `dice-burst 5.4s cubic-bezier(0.15, 0.7, 0.3, 1) ${T.party + b.delay}s infinite`,
              }}
            >
              <Die value={d.value} color={d.color} size={d.size} />
            </div>
          ))}
        </div>
      ))}

      <div className="relative z-10 flex h-full flex-col items-center px-6 pt-8">
        <p className="text-sm font-bold uppercase tracking-[6px] text-[#ffb27a]">La Palificup</p>
        <h1 className="mb-6 text-5xl font-black tracking-tight" style={{ fontFamily: "Arial Black, Arial, sans-serif" }}>
          🏆 Résultats
        </h1>

        {/* podium */}
        <div className="flex flex-1 items-end justify-center gap-4 pb-4 sm:gap-8">
          <Step entry={second} rank={2} height="36vh" color="#C0C0C0" delay={T.second} />
          <Step entry={first} rank={1} height="48vh" color="#E6AC00" delay={T.first} crown />
          <Step entry={third} rank={3} height="26vh" color="#CD7F32" delay={T.third} />
        </div>

        {/* 4th & 5th */}
        <div className="mb-6 flex w-full max-w-3xl flex-col gap-2">
          {[
            { e: fourth, r: 4, d: T.fourth },
            { e: fifth, r: 5, d: T.fifth },
          ]
            .filter((x) => x.e)
            .map(({ e, r, d }) => (
              <div
                key={r}
                className="flex items-center justify-between rounded-xl bg-white/10 px-6 py-3 text-2xl backdrop-blur"
                style={{ opacity: 0, animation: `podium-slide 0.7s ease-out ${d}s forwards` }}
              >
                <span className="flex items-baseline gap-4">
                  <span className="font-black text-[#ffb27a]">{r}e</span>
                  <span className="font-bold">{e!.name}</span>
                  {e!.team && <span className="text-lg text-white/60">{e!.team}</span>}
                </span>
                {e!.points != null && <span className="font-black text-[#ffb27a]">{e!.points} pts</span>}
              </div>
            ))}
        </div>
      </div>

      <div className="absolute right-4 top-4 z-20 flex gap-2">
        <button onClick={onReplay} className="rounded-lg bg-white/15 px-3 py-2 text-sm font-bold hover:bg-white/25">
          ↻ Rejouer
        </button>
        <button onClick={onClose} className="rounded-lg bg-white/15 px-3 py-2 text-sm font-bold hover:bg-white/25">
          Voir les tables
        </button>
      </div>
    </div>
  );
}

function Step({
  entry,
  rank,
  height,
  color,
  delay,
  crown,
}: {
  entry: PodiumEntry | undefined;
  rank: number;
  height: string;
  color: string;
  delay: number;
  crown?: boolean;
}) {
  return (
    <div className="flex w-[26vw] max-w-xs flex-col items-center">
      <div
        className="mb-3 text-center"
        style={{ opacity: 0, animation: `podium-pop 0.8s ease-out ${delay + 0.7}s forwards` }}
      >
        {crown && <div className="text-6xl">👑</div>}
        <p className={`font-black leading-tight ${rank === 1 ? "text-4xl" : "text-3xl"}`}>{entry?.name ?? "—"}</p>
        {entry?.team && <p className="text-lg text-white/70">{entry.team}</p>}
        {entry?.points != null && (
          <p className={`font-black text-[#ffb27a] ${rank === 1 ? "text-3xl" : "text-2xl"}`}>{entry.points} pts</p>
        )}
      </div>
      <div
        className="flex w-full origin-bottom items-start justify-center rounded-t-2xl pt-4 shadow-2xl"
        style={{
          height,
          background: `linear-gradient(180deg, ${color}, ${color}e6)`,
          transform: "scaleY(0)",
          animation: `podium-rise 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) ${delay}s forwards`,
        }}
      >
        <span className="text-7xl font-black text-white/90" style={{ fontFamily: "Arial Black, Arial, sans-serif" }}>
          {rank}
        </span>
      </div>
    </div>
  );
}
