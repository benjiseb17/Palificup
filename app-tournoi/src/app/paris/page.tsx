"use client";

import Link from "next/link";
import useSWR from "swr";
import SiteHeader from "@/components/SiteHeader";

type ParisResponse = {
  enabled: boolean;
  prize: string;
  locked: boolean;
  totalPlayers: number;
  totalBets: number;
  picks: { name: string; team: string; count: number; isWinner: boolean }[];
  winner: string | null;
  winners: string[];
};

const fetcher = (url: string) => fetch(url).then((r) => r.json());
const adminCheckFetcher = (url: string) =>
  fetch(url).then((r) => (r.ok ? true : Promise.reject(new Error("not-admin"))));

export default function ParisPage() {
  const { data } = useSWR<ParisResponse>("/api/paris", fetcher, { refreshInterval: 15000 });
  const { data: isAdminViewer } = useSWR("/api/admin/whoami", adminCheckFetcher, {
    shouldRetryOnError: false,
  });
  const top = data?.picks[0]?.count ?? 0;

  return (
    <>
      <SiteHeader
        subtitle="Tableau des paris"
        right={
          <span className="flex items-center gap-4">
            <Link href="/classement" className="text-sm font-semibold text-orange-label underline underline-offset-2">
              🏆 Classement
            </Link>
            <Link
              href={isAdminViewer ? "/admin" : "/"}
              className="text-sm font-semibold text-orange-label underline underline-offset-2"
            >
              {isAdminViewer ? "← Dashboard" : "Ma table"}
            </Link>
          </span>
        }
      />
      <main className="flex flex-1 flex-col px-6 py-8 max-w-lg w-full mx-auto">
        <h1 className="text-2xl font-extrabold text-ink mb-1">🔮 Qui va gagner ?</h1>
        {!data && <p className="text-caramel">Chargement…</p>}

        {data && !data.enabled && (
          <p className="text-caramel">Les paris ne sont pas ouverts pour ce tournoi.</p>
        )}

        {data && data.enabled && (
          <>
            <p className="text-sm text-caramel mb-4">
              {data.totalBets} pari{data.totalBets > 1 ? "s" : ""} sur {data.totalPlayers} joueurs ·{" "}
              {data.locked
                ? "paris fermés depuis la fin des Poules"
                : "paris ouverts jusqu'à la fin des Poules"}
              {data.prize && ` · à gagner : ${data.prize} 🎁`}
            </p>

            {data.winner && (
              <div className="mb-5 rounded-lg border-2 border-gold bg-gold/15 px-4 py-3">
                <p className="font-extrabold text-ink">🏆 {data.winner} a gagné la Palificup !</p>
                <p className="text-sm text-caramel">
                  {data.winners.length === 0
                    ? "Personne n'avait parié sur lui."
                    : `${data.winners.length} parieur${data.winners.length > 1 ? "s" : ""} repart${
                        data.winners.length > 1 ? "ent" : ""
                      } avec un lot 🎁 : ${data.winners.join(", ")}`}
                </p>
              </div>
            )}

            {data.picks.length === 0 ? (
              <p className="text-caramel">
                Aucun pari pour l&apos;instant. Chaque joueur peut parier depuis son espace (« Ma table »).
              </p>
            ) : (
              <ol className="flex flex-col gap-2">
                {data.picks.map((p, i) => (
                  <li
                    key={p.name}
                    className={`rounded-lg border px-4 py-3 ${
                      p.isWinner ? "border-gold bg-gold/15" : "border-separator bg-cream-alt"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          className="w-7 shrink-0 text-center text-lg font-black"
                          style={{ fontFamily: "Arial Black, Arial, sans-serif" }}
                        >
                          {i + 1}
                        </span>
                        <span className="min-w-0">
                          <span className="font-semibold">
                            {p.isWinner && "🏆 "}
                            {p.name}
                          </span>
                          {p.team && <span className="text-sm text-caramel"> · {p.team}</span>}
                        </span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap font-bold text-accent">
                        {p.count} vote{p.count > 1 ? "s" : ""}
                      </span>
                    </div>
                    <div className="mt-2 ml-10 h-2 overflow-hidden rounded-full bg-cream-row">
                      <div
                        className="h-full rounded-full bg-orange-bright"
                        style={{ width: `${top ? (p.count / top) * 100 : 0}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </main>
    </>
  );
}
