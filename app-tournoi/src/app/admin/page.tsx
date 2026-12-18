"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import SiteHeader from "@/components/SiteHeader";
import TableResultCard from "@/components/TableResultCard";
import { MAX_TABLE_SIZE, MIN_TABLE_SIZE, planTableSizes, poulePreview } from "@/lib/bracket";

const TABLE_SIZE_OPTIONS = Array.from(
  { length: MAX_TABLE_SIZE - MIN_TABLE_SIZE + 1 },
  (_, i) => MIN_TABLE_SIZE + i
);
const QUALIFIER_OPTIONS = Array.from({ length: MAX_TABLE_SIZE - 1 }, (_, i) => i + 1);

type TableSeat = { player_id: string; name: string; finish_rank: string };
type TableSummary = {
  round_id: string;
  stage: string;
  table_number: number;
  gen: number;
  seatCount: number;
  complete: boolean;
  hasDownstream: boolean;
  seats: TableSeat[];
};
type BracketSummary = { status: string; tables: TableSummary[] };
type TableTargets = {
  poules: number;
  quartA: number;
  demiA: number;
  finaleA: number;
  quartB: number;
  demiB: number;
  finaleB: number;
};
type QualifierTargets = {
  quartA: number;
  demiA: number;
  finaleA: number;
  quartB: number;
  demiB: number;
  finaleB: number;
};

const STAGE_FIELDS: { key: keyof TableTargets; configKey: string; label: string; bracket?: "A" | "B" }[] = [
  { key: "poules", configKey: "table_size_poules", label: "Poules" },
  { key: "quartA", configKey: "table_size_quart_a", label: "Quart A", bracket: "A" },
  { key: "demiA", configKey: "table_size_demi_a", label: "Demi A", bracket: "A" },
  { key: "finaleA", configKey: "table_size_finale_a", label: "Finale A", bracket: "A" },
  { key: "quartB", configKey: "table_size_quart_b", label: "Quart B", bracket: "B" },
  { key: "demiB", configKey: "table_size_demi_b", label: "Demi B", bracket: "B" },
  { key: "finaleB", configKey: "table_size_finale_b", label: "Finale B", bracket: "B" },
];
const QUALIFIER_FIELDS: { key: keyof QualifierTargets; configKey: string; label: string; bracket: "A" | "B" }[] = [
  { key: "quartA", configKey: "qualifiers_quart_a", label: "Quart A", bracket: "A" },
  { key: "demiA", configKey: "qualifiers_demi_a", label: "Demi A", bracket: "A" },
  { key: "finaleA", configKey: "qualifiers_finale_a", label: "Finale A", bracket: "A" },
  { key: "quartB", configKey: "qualifiers_quart_b", label: "Quart B", bracket: "B" },
  { key: "demiB", configKey: "qualifiers_demi_b", label: "Demi B", bracket: "B" },
  { key: "finaleB", configKey: "qualifiers_finale_b", label: "Finale B", bracket: "B" },
];
type BetsStatus = {
  enabled: boolean;
  prize: string;
  locked: boolean;
  totalBets: number;
  top: { id: string; name: string; count: number }[];
  votes: { voterId: string; voter: string; pickId: string; pick: string }[];
  players: { id: string; name: string }[];
  winner: string | null;
  winners: string[];
};

type StatusResponse = {
  config: {
    tournament_code?: string;
    status?: string;
    table_target_size?: string;
    poule_qualifiers?: string;
    b_repechage_count?: string;
  };
  playerCount: number;
  drawCount: number;
  hasPresenceColumn: boolean;
  tournamentStarted: boolean;
  lateJoin: {
    possible: boolean;
    reason: string | null;
    unseated: { id: string; name: string }[];
    tables: { round_id: string; table_number: number; seatCount: number }[];
  };
  bets: BetsStatus;
  demoMode: boolean;
  repechageEnabled: boolean;
  tableTargets: TableTargets;
  qualifierTargets: QualifierTargets;
  poules: { tables: TableSummary[]; done: boolean };
  bracketA: BracketSummary;
  bracketB: BracketSummary;
  final: { exists: boolean; complete?: boolean; seatCount?: number; table?: TableSummary };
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

export default function AdminPage() {
  const { data, error, mutate } = useSWR<StatusResponse>("/api/admin/status", fetcher, {
    refreshInterval: 6000,
    shouldRetryOnError: false,
  });

  if (error && (error as { status?: number }).status === 401) {
    return <LoginForm onSuccess={() => mutate()} />;
  }

  if (!data) {
    return (
      <>
        <SiteHeader subtitle="Admin" />
        <main className="flex flex-1 items-center justify-center">
          <p className="text-caramel">Chargement…</p>
        </main>
      </>
    );
  }

  return <Dashboard data={data} refresh={() => mutate()} />;
}

function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erreur");
        return;
      }
      onSuccess();
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <SiteHeader subtitle="Admin" />
      <main className="flex flex-1 items-center justify-center px-6">
        <form onSubmit={submit} className="w-full max-w-xs flex flex-col gap-3">
          <h1 className="text-xl font-extrabold mb-2 text-ink">Admin Palificup</h1>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe admin"
            className="rounded-lg bg-white border border-separator px-4 py-3 outline-none focus:border-accent"
            required
          />
          {error && <p className="text-bad text-sm font-medium">{error}</p>}
          <button
            disabled={loading}
            className="rounded-lg bg-accent hover:bg-[#c94400] disabled:opacity-50 py-3 font-bold text-white"
          >
            {loading ? "…" : "Entrer"}
          </button>
        </form>
      </main>
    </>
  );
}

function Dashboard({ data, refresh }: { data: StatusResponse; refresh: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [code, setCode] = useState(data.config.tournament_code ?? "");
  const [stageSizes, setStageSizes] = useState<Record<string, string>>(() =>
    Object.fromEntries(STAGE_FIELDS.map((f) => [f.configKey, String(data.tableTargets[f.key])]))
  );
  const [qualifierSizes, setQualifierSizes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      QUALIFIER_FIELDS.map((f) => [f.configKey, String(data.qualifierTargets[f.key])])
    )
  );
  const [repechage, setRepechage] = useState(data.repechageEnabled);
  const [pouleQualifiers, setPouleQualifiers] = useState(data.config.poule_qualifiers ?? "1");
  const [bRepechageCount, setBRepechageCount] = useState(data.config.b_repechage_count ?? "1");

  // Live "how many players reach each stage" preview, recomputed from the
  // form fields above as the admin adjusts them — before anything is saved.
  const num = (raw: string, fallback: number) => {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
  };
  const pouleQualifiersNum = num(pouleQualifiers, 1);
  const pouleSizes = planTableSizes(data.playerCount, num(stageSizes.table_size_poules, MAX_TABLE_SIZE));
  const toTableauA = pouleSizes.reduce((sum, s) => sum + Math.min(pouleQualifiersNum, s), 0);
  const toTableauB = repechage ? data.playerCount - toTableauA : 0;
  const bRepechageCountNum = Math.min(num(bRepechageCount, 1), MAX_TABLE_SIZE - 1);
  const aBudget = repechage ? MAX_TABLE_SIZE - bRepechageCountNum : MAX_TABLE_SIZE;
  const aPreview = previewBracket(
    toTableauA,
    {
      quart: num(stageSizes.table_size_quart_a, MAX_TABLE_SIZE),
      demi: num(stageSizes.table_size_demi_a, MAX_TABLE_SIZE),
      finale: num(stageSizes.table_size_finale_a, MAX_TABLE_SIZE),
    },
    {
      quart: num(qualifierSizes.qualifiers_quart_a, 1),
      demi: num(qualifierSizes.qualifiers_demi_a, 1),
      finale: num(qualifierSizes.qualifiers_finale_a, 1),
    },
    aBudget,
    "A"
  );
  const bPreview = repechage
    ? previewBracket(
        toTableauB,
        {
          quart: num(stageSizes.table_size_quart_b, MAX_TABLE_SIZE),
          demi: num(stageSizes.table_size_demi_b, MAX_TABLE_SIZE),
          finale: num(stageSizes.table_size_finale_b, MAX_TABLE_SIZE),
        },
        {
          quart: num(qualifierSizes.qualifiers_quart_b, 1),
          demi: num(qualifierSizes.qualifiers_demi_b, 1),
          finale: num(qualifierSizes.qualifiers_finale_b, 1),
        },
        bRepechageCountNum,
        "B"
      )
    : null;
  const grandFinaleCount = aPreview.finalists + (bPreview?.finalists ?? 0);

  async function call(url: string, body?: unknown) {
    setBusy(url);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage(`Erreur: ${json.error ?? "inconnue"}`);
        return;
      }
      setMessage("OK");
      refresh();
    } catch {
      setMessage("Erreur réseau");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <SiteHeader
        subtitle={`Admin — ${data.playerCount} joueurs`}
        right={
          <span className="flex items-center gap-4">
            <Link href="/admin/projection" className="text-sm font-semibold text-orange-label underline underline-offset-2">
              📽️ Projection
            </Link>
            <Link href="/admin/tuto" className="text-sm font-semibold text-orange-label underline underline-offset-2">
              📖 Tuto
            </Link>
            <Link href="/classement" className="text-sm font-semibold text-orange-label underline underline-offset-2">
              🏆 Classement
            </Link>
            <Link href="/paris" className="text-sm font-semibold text-orange-label underline underline-offset-2">
              🔮 Paris
            </Link>
          </span>
        }
      />
      <main className="flex flex-1 flex-col px-6 py-8 max-w-5xl w-full mx-auto gap-6">
        {message && <p className="text-sm text-caramel font-medium">{message}</p>}

        {!data.tournamentStarted ? (
          <Section title="Lancer le tournoi">
            <p className="text-ink font-semibold">
              {data.hasPresenceColumn
                ? `${data.drawCount} présents pointés sur ${data.playerCount} inscrits`
                : `${data.playerCount} joueurs inscrits`}
              {data.drawCount >= 4 && (
                <span className="text-caramel font-normal">
                  {" "}· {poulePreview(data.drawCount, data.tableTargets.poules)}
                </span>
              )}
            </p>
            <p className="text-caramel text-sm mt-1">
              {data.hasPresenceColumn
                ? "Seuls les joueurs cochés dans la colonne « present » de l'onglet Players seront tirés au sort."
                : "Pas de colonne « present » dans l'onglet Players : tous les inscrits seront tirés au sort."}
            </p>
            <p className="text-caramel text-sm mt-1 mb-4">
              Vérifie le format dans « Configuration avancée » (joueurs par table, qualifiés,
              repêchage) avant de lancer : les Poules sont créées au moment du clic.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  const absents = data.playerCount - data.drawCount;
                  if (
                    !data.hasPresenceColumn ||
                    absents === 0 ||
                    confirm(
                      `Lancer le tirage avec ${data.drawCount} présents ? ${absents} inscrit(s) non pointé(s) seront exclus.`
                    )
                  )
                    call("/api/admin/start");
                }}
                disabled={busy !== null || data.drawCount < 4}
                className="rounded-lg bg-accent hover:bg-[#c94400] disabled:opacity-50 px-5 py-3 font-bold text-white"
              >
                🎲 Lancer le tournoi
              </button>
              {data.demoMode && (
                <button
                  onClick={() => call("/api/demo/seed", { count: 100 })}
                  disabled={busy !== null}
                  className="rounded-lg bg-cream-card hover:bg-separator disabled:opacity-50 px-4 py-3 text-sm font-semibold text-orange-label"
                >
                  Générer 100 joueurs fictifs
                </button>
              )}
            </div>
            {data.playerCount < 4 && (
              <p className="text-bad text-sm mt-2 font-medium">
                Il faut au moins 4 joueurs pour lancer le tournoi.
              </p>
            )}
          </Section>
        ) : (
          <Section title="Phase de Poules">
            <TableList tables={data.poules.tables} onSaved={refresh} />
            {data.bracketA.status === "waiting-poules" || data.bracketA.status === "not-generated" ? (
              <LateJoin lateJoin={data.lateJoin} onDone={refresh} />
            ) : null}
            <p className="text-caramel text-xs mt-2">
              Clique sur une table pour saisir son résultat. Une fois toutes les poules terminées, clique
              ci-dessous pour générer le Tableau A (et B).
            </p>
            {data.poules.done && data.bracketA.status === "not-generated" && (
              <button
                onClick={() => call("/api/admin/generate-from-poules")}
                disabled={busy !== null}
                className="mt-3 rounded-lg bg-accent hover:bg-[#c94400] disabled:opacity-50 px-4 py-3 font-bold text-white"
              >
                {data.repechageEnabled ? "Générer Tableau A + Tableau B" : "Générer Tableau A"}
              </button>
            )}
          </Section>
        )}

        {data.bracketA.status !== "waiting-poules" && data.bracketA.status !== "not-generated" && (
          <Section title="Tableau A">
            <TableList tables={data.bracketA.tables} onSaved={refresh} />
            <BracketAction
              status={data.bracketA.status}
              onAdvance={() => call("/api/admin/advance", { bracket: "A" })}
              busy={busy !== null}
            />
          </Section>
        )}

        {data.repechageEnabled &&
          data.bracketB.status !== "waiting-poules" &&
          data.bracketB.status !== "not-generated" && (
            <Section title="Tableau B (repêchage)">
              <TableList tables={data.bracketB.tables} onSaved={refresh} />
              <BracketAction
                status={data.bracketB.status}
                onAdvance={() => call("/api/admin/advance", { bracket: "B" })}
                busy={busy !== null}
              />
            </Section>
          )}

        {data.bracketA.status === "done" &&
          (data.repechageEnabled ? data.bracketB.status === "done" : true) && (
          <Section title="Grande Finale">
            {!data.final.exists ? (
              <button
                onClick={() => call("/api/admin/finalize")}
                disabled={busy !== null}
                className="rounded-lg bg-accent hover:bg-[#c94400] disabled:opacity-50 px-4 py-3 font-bold text-white"
              >
                Générer la Grande Finale
              </button>
            ) : (
              <>
                <p className="text-caramel mb-3">
                  {data.final.seatCount} joueurs — {data.final.complete ? "résultat complet" : "en attente du résultat"}
                </p>
                {data.final.table && (
                  <div className="mb-4">
                    <TableResultCard
                      key={data.final.table.round_id}
                      table={data.final.table}
                      onSaved={refresh}
                    />
                  </div>
                )}
                {data.final.complete && data.config.status !== "finished" && (
                  <button
                    onClick={() => call("/api/admin/finish")}
                    disabled={busy !== null}
                    className="rounded-lg bg-good hover:opacity-90 disabled:opacity-50 px-4 py-3 font-bold text-white"
                  >
                    Clôturer le tournoi
                  </button>
                )}
                {data.config.status === "finished" && (
                  <p className="text-good font-bold">🏆 Tournoi terminé</p>
                )}
              </>
            )}
          </Section>
        )}

        <Section title="📋 Participants Palificup">
          <ParticipantsSync tournamentStarted={data.tournamentStarted} onDone={refresh} />
        </Section>

        <Section title="🌐 Envoyer les résultats au site">
          <SiteExport />
        </Section>

        <Section title="🔮 Paris sur le vainqueur">
          <BetsAdmin bets={data.bets} playerCount={data.playerCount} onChanged={refresh} />
        </Section>

        {data.tournamentStarted && (
          <Section title="Nouveau tournoi">
            <p className="text-caramel text-sm mb-3">
              Efface toutes les tables, tous les résultats et tous les paris pour repartir de zéro. Les joueurs et
              le format sont conservés, puis tu pourras relancer le tournoi.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  if (confirm("Effacer toutes les tables, tous les résultats et tous les paris du tournoi en cours ?"))
                    call("/api/admin/reset");
                }}
                disabled={busy !== null}
                className="rounded-lg border border-bad text-bad hover:bg-bad/10 disabled:opacity-50 px-4 py-2 text-sm font-semibold"
              >
                Réinitialiser le tournoi
              </button>
              {data.demoMode && (
                <button
                  onClick={() => {
                    if (confirm("Remplacer les joueurs par 100 joueurs fictifs et effacer le tournoi en cours ?"))
                      call("/api/demo/seed", { count: 100 });
                  }}
                  disabled={busy !== null}
                  className="rounded-lg bg-cream-card hover:bg-separator disabled:opacity-50 px-4 py-2 text-sm font-semibold text-orange-label"
                >
                  Repartir avec 100 joueurs fictifs
                </button>
              )}
            </div>
          </Section>
        )}

        <details className="rounded-xl bg-cream-alt border border-separator shadow-sm p-5">
          <summary className="font-extrabold text-ink cursor-pointer select-none">
            ⚙️ Configuration avancée
          </summary>
          <div className="mt-4 max-w-xs">
            <label className="block text-sm font-semibold text-orange-label mb-1">Code du tournoi</label>
            <input
              className="w-full rounded-lg bg-white border border-separator px-3 py-2"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>

          <p className="text-sm font-semibold text-orange-label mt-4 mb-1">
            Joueurs par table, à chaque étape
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {STAGE_FIELDS.filter((f) => repechage || f.bracket !== "B").map((f) => (
              <div key={f.configKey}>
                <label className="block text-xs font-semibold text-caramel mb-1">{f.label}</label>
                <select
                  className="w-full rounded-lg bg-white border border-separator px-2 py-2 text-center font-semibold"
                  value={stageSizes[f.configKey]}
                  onChange={(e) =>
                    setStageSizes((prev) => ({ ...prev, [f.configKey]: e.target.value }))
                  }
                >
                  {TABLE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <p className="text-caramel text-xs mt-1">
            Le nombre de tables est calculé au plus juste (ex : 100 joueurs à 5 = 20 tables, à 4 =
            25). S&apos;il reste 1 ou 2 joueurs, ils sont ajoutés à d&apos;autres tables (jamais
            plus de 5) ; s&apos;il en reste 3 ou plus, ils forment une table à part.
          </p>

          <div className="flex flex-col gap-3 sm:flex-row mt-3">
            <div className="w-48">
              <label className="flex min-h-[2.5rem] items-end text-sm font-semibold text-orange-label mb-1">
                Qualifiés directs par poule
              </label>
              <input
                className="w-full rounded-lg bg-white border border-separator px-3 py-2"
                value={pouleQualifiers}
                onChange={(e) => setPouleQualifiers(e.target.value)}
              />
            </div>
            {repechage && (
              <div className="w-48">
                <label className="flex min-h-[2.5rem] items-end text-sm font-semibold text-orange-label mb-1">
                  Repêchés du Tableau B en finale
                </label>
                <input
                  className="w-full rounded-lg bg-white border border-separator px-3 py-2"
                  value={bRepechageCount}
                  onChange={(e) => setBRepechageCount(e.target.value)}
                />
              </div>
            )}
          </div>
          <p className="text-caramel text-xs mt-1">
            Ex : 1 qualifié/poule + 1 repêché = format standard (1er de poule en Tableau A, le
            reste en Tableau B, un seul repêché rejoint la finale).
          </p>

          <p className="text-sm font-semibold text-orange-label mt-4 mb-1">
            Qualifiés par tour, à chaque étape
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {QUALIFIER_FIELDS.filter((f) => repechage || f.bracket !== "B").map((f) => (
              <div key={f.configKey}>
                <label className="block text-xs font-semibold text-caramel mb-1">{f.label}</label>
                <select
                  className="w-full rounded-lg bg-white border border-separator px-2 py-2 text-center font-semibold"
                  value={qualifierSizes[f.configKey]}
                  onChange={(e) =>
                    setQualifierSizes((prev) => ({ ...prev, [f.configKey]: e.target.value }))
                  }
                >
                  {QUALIFIER_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <p className="text-caramel text-xs mt-1">
            Combien de joueurs par table continuent au tour suivant à cette étape — ex : 2 en
            Quart pour garder du monde, puis 1 (le vainqueur) à partir de la Demi. Se déclenche
            automatiquement dès que tu cliques « Générer le tour suivant ».
          </p>

          <BracketPreviewPanel
            playerCount={data.playerCount}
            toTableauA={toTableauA}
            toTableauB={toTableauB}
            repechage={repechage}
            aPreview={aPreview}
            bPreview={bPreview}
            grandFinaleCount={grandFinaleCount}
          />

          <label className="flex items-center gap-2 mt-4 text-sm font-semibold text-orange-label">
            <input
              type="checkbox"
              checked={repechage}
              onChange={(e) => setRepechage(e.target.checked)}
              className="w-4 h-4 accent-accent"
            />
            Activer le repêchage (Tableau B)
          </label>
          <p className="text-caramel text-xs mt-1">
            Désactivé : les non-qualifiés de poule sont directement éliminés, la Grande Finale
            ne réunit que les qualifiés du Tableau A.
          </p>
          <p className="text-caramel text-xs mt-1 italic">
            Tous ces réglages peuvent être changés à tout moment — ça ne change que les tours pas
            encore générés, jamais ceux déjà joués.
          </p>

          <button
            onClick={() =>
              call("/api/admin/config", {
                tournament_code: code,
                repechage_enabled: repechage,
                poule_qualifiers: pouleQualifiers,
                b_repechage_count: bRepechageCount,
                ...stageSizes,
                ...qualifierSizes,
              })
            }
            disabled={busy !== null}
            className="mt-3 rounded-lg bg-cream-card hover:bg-separator px-4 py-2 text-sm font-semibold text-orange-label"
          >
            Enregistrer
          </button>
          <p className="text-caramel text-sm mt-2">
            Statut : <strong className="text-ink">{data.config.status ?? "non configuré"}</strong>
          </p>
        </details>
      </main>
    </>
  );
}

/**
 * Qualifiés par tour is configured upfront in Configuration avancée (per
 * stage — Quart, Demi, Finale) instead of typed in next to this button, so
 * it can't be left stale between stages.
 */
function BracketAction({
  status,
  onAdvance,
  busy,
}: {
  status: string;
  onAdvance: () => void;
  busy: boolean;
}) {
  if (status === "in-progress") {
    return <p className="text-caramel text-sm mt-2">En attente des résultats de ce tour.</p>;
  }
  if (status === "ready-to-advance") {
    return (
      <button
        onClick={onAdvance}
        disabled={busy}
        className="mt-3 rounded-lg bg-accent hover:bg-[#c94400] disabled:opacity-50 px-4 py-3 font-bold text-white"
      >
        Générer le tour suivant
      </button>
    );
  }
  if (status === "done") {
    return <p className="text-good text-sm font-semibold mt-2">Terminé — prêt pour la Grande Finale.</p>;
  }
  return null;
}

function tableLabel(t: { stage: string; table_number: number }) {
  return t.stage === "Poules" ? `Poule ${t.table_number}` : `Table ${t.table_number}`;
}

/** Live "how many players reach each stage" preview — recomputed from the form
 * fields above as the admin adjusts them, before anything is even saved. */
function BracketPreviewPanel({
  playerCount,
  toTableauA,
  toTableauB,
  repechage,
  aPreview,
  bPreview,
  grandFinaleCount,
}: {
  playerCount: number;
  toTableauA: number;
  toTableauB: number;
  repechage: boolean;
  aPreview: { stages: StagePreviewRow[]; finalists: number; converged: boolean };
  bPreview: { stages: StagePreviewRow[]; finalists: number; converged: boolean } | null;
  grandFinaleCount: number;
}) {
  return (
    <div className="mt-3 rounded-lg bg-cream-row border border-separator p-3">
      <p className="text-xs font-bold uppercase tracking-widest text-orange-label mb-2">
        📊 Aperçu du nombre de joueurs par étape
      </p>
      <ul className="flex flex-col gap-1 text-sm">
        <li>
          <strong className="text-ink">Poules</strong> : {playerCount} joueurs → {toTableauA} vers
          le Tableau A
          {repechage ? ` · ${toTableauB} vers le Tableau B` : " · les autres éliminés"}
        </li>
        {aPreview.stages.map((s) => (
          <li key={s.label} className="pl-3">
            <strong className="text-ink">{s.label}</strong> : {s.entries} joueurs ({s.tables}{" "}
            table{s.tables > 1 ? "s" : ""}) → {s.qualified} qualifié{s.qualified > 1 ? "s" : ""}
          </li>
        ))}
        {!aPreview.converged && (
          <li className="pl-3 text-bad font-medium">
            ⚠️ Ces réglages ne réduisent jamais assez le Tableau A pour atteindre la Grande
            Finale — augmente la taille des tables ou baisse les qualifiés.
          </li>
        )}
        {bPreview &&
          bPreview.stages.map((s) => (
            <li key={s.label} className="pl-3">
              <strong className="text-ink">{s.label}</strong> : {s.entries} joueurs ({s.tables}{" "}
              table{s.tables > 1 ? "s" : ""}) → {s.qualified} qualifié{s.qualified > 1 ? "s" : ""}
            </li>
          ))}
        {bPreview && !bPreview.converged && (
          <li className="pl-3 text-bad font-medium">
            ⚠️ Ces réglages ne réduisent jamais assez le Tableau B pour atteindre la Grande
            Finale — augmente la taille des tables ou baisse les qualifiés.
          </li>
        )}
        <li>
          <strong className="text-ink">🏆 Grande Finale</strong> : {grandFinaleCount} joueurs
        </li>
      </ul>
    </div>
  );
}

type StagePreviewRow = { label: string; entries: number; tables: number; qualified: number };

/**
 * Simulates one bracket (A or B) the same way the real generator would —
 * Quart, then Demi, then Finale (and, if the numbers still don't fit the
 * Grande Finale budget after that, repeats Finale's own size/qualifiers for
 * further rounds, exactly like `targetForRound`/`qualifiersForRound` do for
 * gen >= 3) — stopping as soon as a round's qualifiers fit the budget.
 */
function previewBracket(
  initialEntries: number,
  sizes: { quart: number; demi: number; finale: number },
  qualifiers: { quart: number; demi: number; finale: number },
  budget: number,
  bracketLabel: "A" | "B"
): { stages: StagePreviewRow[]; finalists: number; converged: boolean } {
  if (initialEntries <= 0) return { stages: [], finalists: 0, converged: true };
  const stages: StagePreviewRow[] = [];
  const names = ["Quart", "Demi", "Finale"];
  let entries = initialEntries;
  let gen = 1;
  while (entries > 0 && gen <= 12) {
    const target = gen <= 1 ? sizes.quart : gen === 2 ? sizes.demi : sizes.finale;
    const qual = gen <= 1 ? qualifiers.quart : gen === 2 ? qualifiers.demi : qualifiers.finale;
    const tableSizes = planTableSizes(entries, target);
    const qualified = tableSizes.reduce((sum, s) => sum + Math.min(qual, s), 0);
    stages.push({
      label: `${names[gen - 1] ?? `Tour ${gen}`} ${bracketLabel}`,
      entries,
      tables: tableSizes.length,
      qualified,
    });
    if (qualified <= budget) return { stages, finalists: qualified, converged: true };
    if (qualified >= entries) return { stages, finalists: qualified, converged: false }; // no reduction: would loop forever
    entries = qualified;
    gen++;
  }
  return { stages, finalists: entries, converged: false };
}


function TableList({ tables, onSaved }: { tables: TableSummary[]; onSaved: () => void }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  if (tables.length === 0) return <p className="text-caramel text-sm">Aucune table.</p>;

  // tables arrive sorted by round then table number, so stages come out in play order
  const groups: { stage: string; tables: TableSummary[] }[] = [];
  for (const t of tables) {
    const group = groups.find((g) => g.stage === t.stage);
    if (group) group.tables.push(t);
    else groups.push({ stage: t.stage, tables: [t] });
  }

  // One table open at a time: clicking another table switches to it.
  function toggle(round_id: string) {
    setExpanded((prev) => (prev.has(round_id) ? new Set() : new Set([round_id])));
  }

  /** After a result is saved, open the next table still waiting in the same stage. */
  function savedThenNext(saved: TableSummary) {
    const sameStage = tables.filter((t) => t.stage === saved.stage);
    const idx = sameStage.findIndex((t) => t.round_id === saved.round_id);
    const next = [...sameStage.slice(idx + 1), ...sameStage.slice(0, idx)].find((t) => !t.complete);
    setExpanded(next ? new Set([next.round_id]) : new Set());
    onSaved();
  }

  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => {
        const done = g.tables.filter((t) => t.complete).length;
        const finished = done === g.tables.length;
        return (
          <div key={g.stage} className="rounded-lg border border-separator bg-white/70 p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="font-extrabold text-ink">{g.stage}</h3>
              <span
                className={`text-xs font-semibold rounded-full px-2 py-0.5 ${
                  finished ? "bg-good/15 text-good" : "bg-cream-card text-orange-label"
                }`}
              >
                {finished
                  ? `Terminé · ${g.tables.length} table${g.tables.length > 1 ? "s" : ""}`
                  : `${done}/${g.tables.length} tables rendues`}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {g.tables.map((t) => (
                <button
                  key={t.round_id}
                  onClick={() => toggle(t.round_id)}
                  className={`text-xs font-semibold rounded px-2 py-1 ${
                    t.complete ? "bg-good/15 text-good" : "bg-cream-card text-orange-label"
                  } ${expanded.has(t.round_id) ? "ring-2 ring-accent" : ""}`}
                >
                  {tableLabel(t)}
                </button>
              ))}
            </div>
            {g.tables
              .filter((t) => expanded.has(t.round_id))
              .map((t) => (
                <div key={t.round_id} className="mt-2">
                  <TableResultCard table={t} onSaved={() => savedThenNext(t)} />
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-cream-alt border border-separator shadow-sm p-5">
      <h2 className="font-extrabold mb-3 text-ink">{title}</h2>
      {children}
    </section>
  );
}

/* ───────────────────────── Paris (admin) ───────────────────────── */

async function postBets(body: unknown): Promise<string | null> {
  try {
    const res = await fetch("/api/admin/bets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    return (await res.json().catch(() => ({}))).error ?? "Erreur.";
  } catch {
    return "Impossible de contacter le serveur.";
  }
}

function BetsAdmin({
  bets,
  playerCount,
  onChanged,
}: {
  bets: BetsStatus;
  playerCount: number;
  onChanged: () => void;
}) {
  const [prize, setPrize] = useState(bets.prize);
  const [view, setView] = useState<"par-joueur" | "par-parieur">("par-joueur");
  const [query, setQuery] = useState("");
  const [voterId, setVoterId] = useState("");
  const [pickId, setPickId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(body: unknown, okMsg: string) {
    setBusy(true);
    setMsg(null);
    const err = await postBets(body);
    setBusy(false);
    setMsg(err ?? okMsg);
    if (!err) onChanged();
  }

  const q = query
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  const match = (s: string) =>
    !q || s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q);
  const votersByPick = new Map<string, string[]>();
  bets.votes.forEach((v) => votersByPick.set(v.pickId, [...(votersByPick.get(v.pickId) ?? []), v.voter]));

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Réglages : à faire une fois le jour J */}
      <div className="flex flex-col gap-3 rounded-lg border border-separator bg-cream-row p-4">
        <label className="flex items-center gap-3 text-sm font-semibold">
          <input
            type="checkbox"
            checked={bets.enabled}
            disabled={busy}
            onChange={(e) =>
              run(
                { enabled: e.target.checked },
                e.target.checked ? "Paris activés pour les joueurs." : "Paris masqués pour les joueurs."
              )
            }
            className="h-5 w-5 accent-accent"
          />
          Paris {bets.enabled ? "activés" : "désactivés"} pour les joueurs
          <span className="font-normal text-caramel">
            · {bets.locked ? "fermés (Poules terminées)" : "ouverts jusqu'à la fin des Poules"}
          </span>
        </label>
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-widest text-orange-label">
            Lot à gagner (affiché aux joueurs)
          </p>
          <div className="flex gap-2">
            <input
              value={prize}
              onChange={(e) => setPrize(e.target.value)}
              placeholder="ex. un jeu de Perudo offert par Asmodee"
              className="flex-1 rounded-lg border border-separator bg-white px-3 py-2 text-sm"
            />
            {prize.trim() !== bets.prize && (
              <button
                onClick={() => run({ prize }, "Lot enregistré.")}
                disabled={busy}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                Enregistrer
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. Lots à remettre */}
      {bets.winner && (
        <div className="rounded-lg border-2 border-gold bg-gold/15 px-4 py-3 text-sm">
          <p className="font-bold text-ink">
            🎁 Lots à remettre ({bets.winners.length}) — vainqueur : {bets.winner}
          </p>
          <p className="text-caramel">
            {bets.winners.length > 0 ? bets.winners.join(", ") : "Personne n'avait parié sur lui."}
          </p>
        </div>
      )}

      {/* 3. Qui a voté pour qui */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-ink">
            Qui a voté pour qui — {bets.totalBets} pari{bets.totalBets > 1 ? "s" : ""} sur {playerCount} joueurs
          </p>
          <div className="flex gap-1 text-xs font-bold">
            {(["par-joueur", "par-parieur"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded-lg px-3 py-1.5 ${view === v ? "bg-accent text-white" : "bg-cream-card text-orange-label"}`}
              >
                {v === "par-joueur" ? "Par joueur choisi" : "Par parieur"}
              </button>
            ))}
          </div>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un nom…"
          className="mb-2 w-full rounded-lg border border-separator bg-white px-3 py-2 text-sm"
        />
        {bets.totalBets === 0 ? (
          <p className="text-sm text-caramel">Aucun pari pour l&apos;instant.</p>
        ) : view === "par-joueur" ? (
          <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto">
            {bets.top
              .filter((p) => match(p.name) || (votersByPick.get(p.id) ?? []).some(match))
              .map((p) => (
                <li key={p.id} className="rounded-lg border border-separator bg-white px-3 py-2 text-sm">
                  <p>
                    <span className="font-bold">{p.name}</span>{" "}
                    <span className="text-accent font-bold">
                      — {p.count} vote{p.count > 1 ? "s" : ""}
                    </span>
                  </p>
                  <p className="text-caramel">{(votersByPick.get(p.id) ?? []).join(", ")}</p>
                </li>
              ))}
          </ul>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-widest text-orange-label">
                <th className="py-1">Parieur</th>
                <th className="py-1">A parié sur</th>
              </tr>
            </thead>
            <tbody>
              {bets.votes
                .filter((v) => match(v.voter) || match(v.pick))
                .map((v) => (
                  <tr key={v.voterId} className="border-t border-separator">
                    <td className="py-1.5 font-medium">{v.voter}</td>
                    <td className="py-1.5">{v.pick}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>

      {/* 4. Saisie pour un joueur sans téléphone */}
      {!bets.winner && (
        <div className="rounded-lg border border-separator bg-cream-row p-4">
          <p className="mb-2 text-sm font-bold text-ink">Enregistrer un pari pour un joueur</p>
          <p className="mb-2 text-xs text-caramel">
            Pour un joueur sans téléphone ou pour corriger une erreur (possible même après les Poules, tant que
            la finale n&apos;est pas jouée).
          </p>
          <div className="flex flex-wrap gap-2">
            <select
              value={voterId}
              onChange={(e) => {
                setVoterId(e.target.value);
                setPickId(bets.votes.find((v) => v.voterId === e.target.value)?.pickId ?? "");
              }}
              className="min-w-40 flex-1 rounded-lg border border-separator bg-white px-3 py-2 text-sm"
            >
              <option value="">— Parieur —</option>
              {bets.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={pickId}
              onChange={(e) => setPickId(e.target.value)}
              className="min-w-40 flex-1 rounded-lg border border-separator bg-white px-3 py-2 text-sm"
            >
              <option value="">— Aucun pari —</option>
              {bets.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => run({ playerId: voterId, pickId }, "Pari enregistré.")}
              disabled={busy || !voterId}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              Valider
            </button>
          </div>
        </div>
      )}

      {msg && <p className="text-sm font-medium text-caramel">{msg}</p>}
      <Link href="/paris" className="text-sm font-semibold text-orange-label underline underline-offset-2">
        Tableau des paris public →
      </Link>
    </div>
  );
}

/* ───────────────────────── Retardataire ───────────────────────── */

function LateJoin({
  lateJoin,
  onDone,
}: {
  lateJoin: StatusResponse["lateJoin"];
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [playerId, setPlayerId] = useState("");
  const [name, setName] = useState("");
  const [roundId, setRoundId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/late-player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          playerId ? { playerId, round_id: roundId || undefined } : { name, round_id: roundId || undefined }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg({ ok: false, text: json.error ?? "Erreur." });
        return;
      }
      setMsg({ ok: true, text: `✅ ${json.message}` });
      setPlayerId("");
      setName("");
      setRoundId("");
      onDone();
    } catch {
      setMsg({ ok: false, text: "Impossible de contacter le serveur." });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="mt-3">
        <button
          onClick={() => setOpen(true)}
          className="rounded-lg border border-accent px-4 py-2 text-sm font-bold text-accent hover:bg-accent/10"
        >
          ➕ Ajouter un retardataire
        </button>
        {msg && <p className={`mt-1 text-sm font-medium ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-separator bg-cream-row p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-bold text-ink">➕ Ajouter un retardataire</p>
        <button onClick={() => setOpen(false)} className="text-xs font-semibold text-caramel underline">
          Fermer
        </button>
      </div>
      {!lateJoin.possible ? (
        <p className="text-sm text-bad">{lateJoin.reason}</p>
      ) : (
        <>
          <p className="mb-3 text-xs text-caramel">
            Il est placé dans une poule qui n&apos;a pas encore de résultat (par défaut la moins remplie). Il sera
            aussi coché présent dans le Sheet.
          </p>
          <div className="flex flex-col gap-2">
            <select
              value={playerId}
              onChange={(e) => {
                setPlayerId(e.target.value);
                if (e.target.value) setName("");
              }}
              className="rounded-lg border border-separator bg-white px-3 py-2 text-sm"
            >
              <option value="">— Inscrit non placé ({lateJoin.unseated.length}) —</option>
              {lateJoin.unseated.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (e.target.value) setPlayerId("");
              }}
              placeholder="…ou nom d'un nouveau joueur (pas dans la liste)"
              className="rounded-lg border border-separator bg-white px-3 py-2 text-sm"
            />
            <select
              value={roundId}
              onChange={(e) => setRoundId(e.target.value)}
              className="rounded-lg border border-separator bg-white px-3 py-2 text-sm"
            >
              <option value="">
                Automatique — table {lateJoin.tables[0]?.table_number} ({lateJoin.tables[0]?.seatCount} joueurs)
              </option>
              {lateJoin.tables.map((t) => (
                <option key={t.round_id} value={t.round_id}>
                  Table {t.table_number} ({t.seatCount} joueurs)
                </option>
              ))}
            </select>
            <button
              onClick={submit}
              disabled={busy || (!playerId && !name.trim())}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-[#c94400] disabled:opacity-50"
            >
              {busy ? "…" : "Placer à une table"}
            </button>
          </div>
        </>
      )}
      {msg && <p className={`mt-2 text-sm font-medium ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
    </div>
  );
}

/* ───────────────────────── Import des inscrits HelloAsso ───────────────────────── */

type SyncReport = {
  sourceCount: number;
  players: { id: string; name: string; team: string }[];
  added: string[];
  removed: string[];
  teamChanged: { name: string; before: string; after: string }[];
  skipped: { name: string; reason: string }[];
  duplicates: string[];
  applied: boolean;
};

function ParticipantsSync({
  tournamentStarted,
  onDone,
}: {
  tournamentStarted: boolean;
  onDone: () => void;
}) {
  const [report, setReport] = useState<SyncReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(apply: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/participants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apply }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erreur.");
        return;
      }
      setReport(json);
      if (json.applied) onDone();
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-caramel text-sm">
        Remplace toute la liste des joueurs (onglet <code>Players</code>) par les inscrits du Sheet
        « Participants Palificup » (billets « Place joueur » validés), dans l&apos;ordre du Sheet, numérotés à
        partir de 1. Seuls le nom et l&apos;équipe sont copiés. Les joueurs déjà pointés gardent leur case
        « present » et leurs paris sont conservés.
      </p>
      {tournamentStarted && (
        <p className="text-sm font-medium text-bad">
          Le tirage a eu lieu : pour importer, réinitialise d&apos;abord le tournoi (section « Nouveau tournoi »).
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => run(false)}
          disabled={busy}
          className="rounded-lg border border-accent px-4 py-2 text-sm font-bold text-accent hover:bg-accent/10 disabled:opacity-50"
        >
          {busy ? "…" : "1. Voir la nouvelle liste"}
        </button>
        {report && !report.applied && !tournamentStarted && report.players.length > 0 && (
          <button
            onClick={() => {
              if (
                confirm(
                  `Remplacer les joueurs de l'appli par les ${report.players.length} joueurs de « Participants Palificup » ?` +
                    (report.removed.length ? ` ${report.removed.length} joueur(s) actuel(s) seront retirés.` : "")
                )
              )
                run(true);
            }}
            disabled={busy}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-[#c94400] disabled:opacity-50"
          >
            2. Remplacer la liste des joueurs
          </button>
        )}
      </div>
      {error && <p className="text-sm font-medium text-bad">{error}</p>}
      {report && (
        <div className="rounded-lg border border-separator bg-cream-row p-4 text-sm">
          <p className="mb-2 font-bold text-ink">
            {report.applied
              ? `✅ Liste remplacée : ${report.players.length} joueurs dans l'appli.`
              : `Aperçu (rien n'est encore écrit) : ${report.players.length} joueurs, depuis ${report.sourceCount} billets.`}
          </p>
          <ReportList
            title="Nouvelle liste"
            items={report.players.map((p) => `${p.id}. ${p.name}${p.team ? ` (${p.team})` : ""}`)}
          />
          <ReportList title="Retirés de l'appli" items={report.removed} />
          <ReportList
            title="Équipe remplacée par celle de HelloAsso"
            items={report.teamChanged.map((t) => `${t.name} : « ${t.before} » → « ${t.after} »`)}
          />
          <ReportList title="Ignorés" items={report.skipped.map((x) => `${x.name} (${x.reason})`)} />
          <ReportList title="Plusieurs billets au même nom (gardés et numérotés, à renommer dans le Sheet)" items={report.duplicates} />
        </div>
      )}
    </div>
  );
}

function ReportList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <details className="mb-1">
      <summary className="cursor-pointer font-semibold text-ink">
        {title} ({items.length})
      </summary>
      <p className="mt-1 text-caramel">{items.join(", ")}</p>
    </details>
  );
}

type ExportLine = { name: string; result: string; points: number };
type SiteExportReport = {
  tab: string;
  slot: number;
  ready: boolean;
  stillPlaying: number;
  updated: ExportLine[];
  added: ExportLine[];
  overwritten: { name: string; before: string; after: string }[];
  lookAlikes: { name: string; existing: string }[];
  unnamed: string[];
  baremeMismatch: string[];
  applied: boolean;
};

/** Writes the evening's results into the Google Sheet behind palificup.fr/classement. */
function SiteExport() {
  const { data: settings } = useSWR<{ sheetId: string; slot: number }>("/api/admin/site-export", fetcher);
  const [sheet, setSheet] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [report, setReport] = useState<SiteExportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sheetValue = sheet ?? settings?.sheetId ?? "";
  const slotValue = slot ?? String(settings?.slot ?? 6);

  async function run(apply: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/site-export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apply, sheet: sheetValue, slot: slotValue }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erreur.");
        return;
      }
      setReport(json);
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setBusy(false);
    }
  }

  const fmt = (l: ExportLine) => `${l.name} : ${l.result} · ${l.points} pts`;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-caramel text-sm">
        Une fois la Grande Finale saisie, remplit l&apos;onglet « Import T6 » du Sheet du classement (nom + résultat
        de chaque joueur) et ajoute les nouveaux joueurs en bas de l&apos;onglet « Saisie » : les formules du Sheet
        calculent les points et le classement du site se met à jour. On peut relancer l&apos;envoi après une
        correction, il remplace l&apos;import précédent.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[16rem] flex-1 flex-col text-sm text-caramel">
          Lien du Google Sheet du classement
          <input
            value={sheetValue}
            onChange={(e) => setSheet(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/…/edit"
            className="mt-1 rounded-lg border border-separator bg-white px-3 py-2 text-ink"
          />
        </label>
        <label className="flex flex-col text-sm text-caramel">
          Tournoi
          <select
            value={slotValue}
            onChange={(e) => setSlot(e.target.value)}
            className="mt-1 rounded-lg border border-separator bg-white px-3 py-2 text-ink"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                T{n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => run(false)}
          disabled={busy || !sheetValue}
          className="rounded-lg border border-accent px-4 py-2 text-sm font-bold text-accent hover:bg-accent/10 disabled:opacity-50"
        >
          {busy ? "…" : "1. Aperçu de l'export"}
        </button>
        {report && !report.applied && report.ready && (
          <button
            onClick={() => {
              if (
                confirm(
                  `Envoyer les résultats de ${report.updated.length + report.added.length} joueurs dans « ${report.tab} » (${report.added.length} nouveaux ajoutés dans Saisie) ?`
                )
              )
                run(true);
            }}
            disabled={busy}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-[#c94400] disabled:opacity-50"
          >
            2. Envoyer au site
          </button>
        )}
      </div>
      {error && <p className="text-sm font-medium text-bad">{error}</p>}
      {report && (
        <div className="rounded-lg border border-separator bg-cream-row p-4 text-sm">
          <p className="mb-2 font-bold text-ink">
            {report.applied
              ? `✅ Envoyé : ${report.updated.length} joueurs déjà au classement, ${report.added.length} nouveaux (onglet « ${report.tab} »).`
              : `Aperçu (rien n'est encore écrit) — onglet « ${report.tab} ».`}
          </p>
          {!report.ready && (
            <p className="mb-2 font-medium text-bad">
              Tournoi pas terminé{report.stillPlaying ? ` (${report.stillPlaying} joueurs encore en jeu)` : ""} : l&apos;envoi
              sera possible une fois la Grande Finale saisie.
            </p>
          )}
          <ReportList
            title="⚠️ Noms proches d'un joueur déjà au classement (même personne ? corrige le nom dans l'onglet Players)"
            items={report.lookAlikes.map((x) => `${x.name} ↔ ${x.existing}`)}
          />
          <ReportList title="⚠️ Barème du Sheet différent de l'appli" items={report.baremeMismatch} />
          <ReportList
            title="⚠️ Billets encore numérotés, non envoyés (renomme-les dans l'onglet Players)"
            items={report.unnamed}
          />
          <ReportList
            title="Résultat déjà envoyé qui va changer"
            items={report.overwritten.map((x) => `${x.name} : « ${x.before} » → « ${x.after} »`)}
          />
          <ReportList title="Joueurs déjà au classement (mis à jour)" items={report.updated.map(fmt)} />
          <ReportList title="Nouveaux joueurs (ajoutés en bas de Saisie)" items={report.added.map(fmt)} />
        </div>
      )}
    </div>
  );
}
