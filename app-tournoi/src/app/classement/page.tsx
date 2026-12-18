"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import SiteHeader from "@/components/SiteHeader";

type IndividualEntry = {
  rank: number;
  name: string;
  team: string;
  points: number;
  stage: string;
  provisional: boolean;
};
type TeamEntry = { rank: number; team: string; points: number };

const fetcher = (url: string) => fetch(url).then((r) => r.json());
const adminCheckFetcher = (url: string) =>
  fetch(url).then((r) => (r.ok ? true : Promise.reject(new Error("not-admin"))));

export default function ClassementPage() {
  const [tab, setTab] = useState<"individuel" | "equipe">("individuel");
  const { data } = useSWR<{ individual: IndividualEntry[]; team: TeamEntry[] }>(
    "/api/classement",
    fetcher,
    { refreshInterval: 15000 }
  );
  // Whoever is admin might also be a registered player in their own
  // tournament — "Ma table" would then bounce through "/" into THEIR OWN
  // player view instead of back to the admin they came from. Detect an
  // admin session and point back to the dashboard instead in that case.
  const { data: isAdminViewer } = useSWR("/api/admin/whoami", adminCheckFetcher, {
    shouldRetryOnError: false,
  });

  return (
    <>
      <SiteHeader
        subtitle="Classement officiel"
        right={
          <span className="flex items-center gap-4">
            <Link href="/paris" className="text-sm font-semibold text-orange-label underline underline-offset-2">
              🔮 Paris
            </Link>
            <Link href="/regles" className="text-sm font-semibold text-orange-label underline underline-offset-2">
              📖 Règles
            </Link>
            {isAdminViewer ? (
              <Link href="/admin" className="text-sm font-semibold text-orange-label underline underline-offset-2">
                ← Dashboard
              </Link>
            ) : (
              <Link href="/" className="text-sm font-semibold text-orange-label underline underline-offset-2">
                Ma table
              </Link>
            )}
          </span>
        }
      />
      <main className="flex flex-1 flex-col px-6 py-8 max-w-lg w-full mx-auto">
        <div className="flex gap-2 mb-4">
          <TabButton active={tab === "individuel"} onClick={() => setTab("individuel")}>
            Individuel
          </TabButton>
          <TabButton active={tab === "equipe"} onClick={() => setTab("equipe")}>
            Par équipe
          </TabButton>
        </div>

        {!data && <p className="text-caramel">Chargement…</p>}

        {data && tab === "individuel" && data.individual.length > 0 && (
          <p className="mb-3 text-xs text-caramel">
            Seuls les joueurs éliminés apparaissent, avec leurs points définitifs. Ceux encore en jeu
            arriveront au fur et à mesure de leur élimination.
          </p>
        )}

        {data && tab === "individuel" && (
          <ol className="flex flex-col gap-2">
            {data.individual.map((e) => (
              <li
                key={`${e.rank}-${e.name}`}
                className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 ${rankStyle(e.rank)}`}
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 shrink-0 text-center font-black text-lg" style={{ fontFamily: "Arial Black, Arial, sans-serif" }}>
                    {e.rank}
                  </span>
                  <span className="min-w-0">
                    <span className="font-semibold">{e.name}</span>
                    {e.team && <span className="text-caramel text-sm"> · {e.team}</span>}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5 whitespace-nowrap">
                  <span className="font-bold text-accent">
                    {e.provisional ? "≥ " : ""}
                    {e.points} pts
                  </span>
                  {e.provisional && (
                    <span className="text-[11px] font-semibold text-orange-label">en jeu</span>
                  )}
                </span>
              </li>
            ))}
            {data.individual.length === 0 && (
              <p className="text-caramel">Le classement se remplira au fur et à mesure des éliminations.</p>
            )}
          </ol>
        )}

        {data && tab === "equipe" && (
          <ol className="flex flex-col gap-2">
            {data.team.map((e) => (
              <li
                key={e.team}
                className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 ${rankStyle(e.rank)}`}
              >
                <span className="flex items-center gap-3">
                  <span className="w-7 text-center font-black text-lg" style={{ fontFamily: "Arial Black, Arial, sans-serif" }}>
                    {e.rank}
                  </span>
                  <span className="font-semibold">{e.team}</span>
                </span>
                <span className="font-bold text-accent">{e.points} pts</span>
              </li>
            ))}
            {data.team.length === 0 && (
              <p className="text-caramel">Aucune équipe pour l&apos;instant.</p>
            )}
          </ol>
        )}
      </main>
    </>
  );
}

function rankStyle(rank: number) {
  if (rank === 1) return "bg-gold/15 border-l-4 border-l-gold border-separator";
  if (rank === 2) return "bg-silver/15 border-l-4 border-l-silver border-separator";
  if (rank === 3) return "bg-bronze/15 border-l-4 border-l-bronze border-separator";
  return "bg-cream-alt border-separator";
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-lg text-sm font-bold tracking-wide ${
        active ? "bg-accent text-white" : "bg-cream-card text-orange-label"
      }`}
    >
      {children}
    </button>
  );
}
