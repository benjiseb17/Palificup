"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import LogoutButton from "@/components/LogoutButton";
import SiteHeader from "@/components/SiteHeader";

type Player = { id: string; name: string; team: string };
type BetInfo = {
  enabled: boolean;
  prize: string;
  pick: { id: string; name: string } | null;
  locked: boolean;
  outcome: "won" | "lost" | null;
  candidates: Player[];
};
type MeResponse = {
  player: Player;
  bet: BetInfo;
  view: ApiView;
  teamChangeLocked: boolean;
  availableTeams: string[];
};
type Seatmate = { player: Player; finishRank: string | null };
type RoundRules =
  | { kind: "poule"; qualifiers: number; repechageEnabled: boolean }
  | { kind: "bracket"; qualifiers: number; reachesFinal: boolean }
  | { kind: "final" };
type ApiView =
  | { status: "not-started" }
  | { status: "not-drawn"; notCheckedIn: boolean }
  | {
      status: "playing" | "waiting-table-results";
      round: { round_id: string; stage: string; table_number: string };
      stage: string;
      seatmates: Seatmate[];
      rules: RoundRules;
    }
  | { status: "waiting-next-round"; lastStage: string }
  | { status: "eliminated"; lastStage: string; points: number }
  | { status: "tournament-done"; finalRank: string | null; points: number };

const fetcher = (url: string) =>
  fetch(url).then(async (r) => {
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "erreur");
    return r.json();
  });

export default function MaTablePage() {
  const router = useRouter();
  const { data, error, mutate } = useSWR<MeResponse>("/api/me", fetcher, {
    refreshInterval: 8000,
  });

  useEffect(() => {
    if (error) router.push("/");
  }, [error, router]);

  return (
    <>
      <SiteHeader
        subtitle="Ma table"
        right={
          <span className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
            <Link
              href="/paris"
              className="text-sm font-semibold text-orange-label underline underline-offset-2"
            >
              🔮 Paris
            </Link>
            <Link
              href="/regles"
              className="text-sm font-semibold text-orange-label underline underline-offset-2"
            >
              📖 Règles
            </Link>
            <Link
              href="/classement"
              className="text-sm font-semibold text-orange-label underline underline-offset-2"
            >
              🏆 Classement
            </Link>
            <LogoutButton />
          </span>
        }
      />
      {!data ? (
        <Centered>
          <p className="text-caramel">Chargement…</p>
        </Centered>
      ) : (
        <Content data={data} mutate={mutate} />
      )}
    </>
  );
}

function Content({ data, mutate }: { data: MeResponse; mutate: () => void }) {
  const { player, view, teamChangeLocked, availableTeams, bet } = data;
  const [tutoOpen, setTutoOpen] = useState(() => !hasSeenTuto(player.id));

  function closeTuto() {
    markTutoSeen(player.id);
    setTutoOpen(false);
  }

  return (
    <main className="flex flex-1 flex-col px-6 py-8 max-w-md w-full mx-auto">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-caramel mb-1">Bonjour</p>
          <h1 className="text-2xl font-extrabold mb-4 text-ink">{player.name}</h1>
        </div>
        <button
          type="button"
          onClick={() => setTutoOpen(true)}
          className="mt-1 shrink-0 rounded-full border border-separator bg-cream-alt px-3 py-1 text-xs font-bold text-orange-label"
        >
          ❓ Tuto
        </button>
      </div>

      {tutoOpen && <Tutorial name={player.name} betsEnabled={bet.enabled} onClose={closeTuto} />}

      {bet.enabled && <BetSection bet={bet} meId={player.id} onChanged={() => mutate()} />}

      <TeamSection
        player={player}
        locked={teamChangeLocked}
        availableTeams={availableTeams}
        onChanged={() => mutate()}
      />

      {view.status === "not-started" && (
        <Card>
          <p>Le tournoi n&apos;a pas encore démarré. Reviens dès que l&apos;admin lance les poules.</p>
        </Card>
      )}

      {view.status === "not-drawn" && (
        <div className="rounded-xl border-2 border-bad/50 bg-bad/5 p-5">
          <p className="text-lg font-bold text-ink mb-1">
            {view.notCheckedIn
              ? "⚠️ Tu n'as pas été pointé à l'accueil"
              : "⚠️ Tu ne fais pas partie du tirage"}
          </p>
          <p className="text-caramel">
            {view.notCheckedIn
              ? "Le tirage au sort ne prend que les joueurs pointés présents, et tu n'en fais pas partie. Va voir l'organisation à l'accueil avec ton billet."
              : "Le tirage au sort a eu lieu sans toi. Va voir l'organisation à l'accueil."}
          </p>
        </div>
      )}

      {(view.status === "playing" || view.status === "waiting-table-results") && (
        <TableView view={view} meId={player.id} />
      )}

      {view.status === "waiting-next-round" && (
        <Card>
          <p className="text-lg font-bold mb-1">🎉 Tu passes au tour suivant !</p>
          <p className="text-caramel">
            Tu as fini {view.lastStage}. En attente que l&apos;admin lance la table suivante — reste sur cette page.
          </p>
        </Card>
      )}

      {view.status === "eliminated" && (
        <Card>
          <p className="text-lg font-bold mb-1">Tournoi terminé pour toi</p>
          <p className="text-caramel mb-3">Éliminé en {view.lastStage}.</p>
          <p className="text-3xl font-black text-accent">{view.points} points</p>
          <Link href="/classement" className="mt-4 inline-block underline underline-offset-2 text-sm text-orange-label">
            Voir le classement général →
          </Link>
        </Card>
      )}

      {view.status === "tournament-done" && (
        <Card>
          <p className="text-lg font-bold mb-1">Grande Finale terminée !</p>
          <p className="text-caramel mb-3">
            Tu as fini {view.finalRank === "1" ? "🏆 vainqueur" : `${view.finalRank}e`} de la finale.
          </p>
          <p className="text-3xl font-black text-accent">{view.points} points</p>
          <Link href="/classement" className="mt-4 inline-block underline underline-offset-2 text-sm text-orange-label">
            Voir le classement général →
          </Link>
        </Card>
      )}
    </main>
  );
}

function TeamSection({
  player,
  locked,
  availableTeams,
  onChanged,
}: {
  player: Player;
  locked: boolean;
  availableTeams: string[];
  onChanged: () => void;
}) {
  const [selected, setSelected] = useState(player.team ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = selected !== (player.team ?? "");

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/me/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ team: selected }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erreur.");
        return;
      }
      onChanged();
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setSaving(false);
    }
  }

  if (locked) {
    return (
      <div className="mb-6 rounded-lg border border-separator bg-cream-alt px-4 py-3">
        <p className="text-xs font-bold uppercase tracking-widest text-orange-label mb-1">
          Mon équipe
        </p>
        <p className="font-semibold text-ink">{player.team || "Aucune équipe"}</p>
        <p className="text-caramel text-xs mt-1">
          Verrouillée : les Poules sont terminées.
        </p>
      </div>
    );
  }

  return (
    <div className="mb-6 rounded-lg border border-separator bg-cream-alt px-4 py-3">
      <p className="text-xs font-bold uppercase tracking-widest text-orange-label mb-2">
        Mon équipe
      </p>
      <div className="flex gap-2">
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="flex-1 rounded-lg border border-separator bg-white px-3 py-2 text-sm font-medium"
        >
          <option value="">— Aucune équipe —</option>
          {availableTeams.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {dirty && (
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-accent hover:bg-[#c94400] disabled:opacity-50 px-4 py-2 text-sm font-bold text-white"
          >
            {saving ? "…" : "Changer"}
          </button>
        )}
      </div>
      {error && <p className="text-bad text-xs mt-1 font-medium">{error}</p>}
      <p className="text-caramel text-xs mt-1">
        Pour créer une nouvelle équipe, va voir les admins du tournoi. Modifiable jusqu&apos;à
        la fin des Poules.
      </p>
    </div>
  );
}

/**
 * Read-only: only the admin enters table results now (from the /admin dashboard).
 * Players just watch their table and, once the result is in, their rank.
 */
function TableView({
  view,
  meId,
}: {
  view: Extract<ApiView, { status: "playing" | "waiting-table-results" }>;
  meId: string;
}) {
  const [historyName, setHistoryName] = useState<string | null>(null);

  return (
    <Card>
      <p className="text-xs font-bold uppercase tracking-widest text-orange-label mb-1">
        {view.stage}
      </p>
      <h2 className="text-lg font-extrabold mb-3 text-ink">Table {view.round.table_number}</h2>

      <RoundRulesCard rules={view.rules} />

      <p className="text-caramel text-xs mb-3">
        {view.status === "waiting-table-results"
          ? "Résultat enregistré par l'organisation. En attente que les autres tables de ce tour terminent."
          : "Allez, donnez votre score aux organisateurs une fois la partie finie !"}
      </p>
      <p className="text-xs font-semibold text-orange-label mb-2">
        👆 Touche un joueur pour voir son historique des tournois précédents.
      </p>
      <ul className="flex flex-col gap-2">
        {view.seatmates
          .slice()
          .sort((a, b) => Number(a.finishRank ?? 99) - Number(b.finishRank ?? 99))
          .map((s) => (
            <SeatmateRow
              key={s.player.id}
              name={s.player.name}
              isMe={s.player.id === meId}
              onOpenHistory={setHistoryName}
              right={
                s.finishRank ? (
                  <span className="text-caramel text-sm font-semibold">#{s.finishRank}</span>
                ) : null
              }
            />
          ))}
      </ul>

      <PlayerHistoryModal name={historyName} onClose={() => setHistoryName(null)} />
    </Card>
  );
}

/**
 * Explains what's at stake at this table: how many qualify, whether the
 * rest are out for good or get a second chance, and whether clearing this
 * table sends you straight to the Grande Finale. For A/B rounds the
 * qualifiers count is whatever the admin configured for this stage upfront
 * (Configuration avancée), which can still be edited there before this
 * round is actually generated.
 */
function RoundRulesCard({ rules }: { rules: RoundRules }) {
  if (rules.kind === "final") {
    return (
      <p className="text-base font-medium text-caramel mb-3 rounded-lg bg-cream-row border border-separator px-4 py-3">
        🏆 Grande Finale : le vainqueur de cette table remporte le tournoi.
      </p>
    );
  }

  const n = rules.qualifiers;
  // "Le 1er de la table monte..." vs "Les 2 premiers de la table montent..."
  const subject = n === 1 ? "Le 1er de la table" : `Les ${n} premiers de la table`;

  if (rules.kind === "poule") {
    return (
      <p className="text-base font-medium text-caramel mb-3 rounded-lg bg-cream-row border border-separator px-4 py-3">
        {subject} {n === 1 ? "monte" : "montent"} directement au Tableau A.{" "}
        {rules.repechageEnabled
          ? "Les autres rejoignent le Tableau B (repêchage) — personne n'est éliminé après les Poules."
          : "Les autres sont éliminés."}
      </p>
    );
  }

  return (
    <p className="text-base font-medium text-caramel mb-3 rounded-lg bg-cream-row border border-separator px-4 py-3">
      {subject}{" "}
      {rules.reachesFinal
        ? n === 1
          ? "rejoint directement la 🏁 Grande Finale"
          : "rejoignent directement la 🏁 Grande Finale"
        : n === 1
          ? "continue au tour suivant"
          : "continuent au tour suivant"}
      . Les autres sont éliminés définitivement.
      {!rules.reachesFinal &&
        " Il reste donc au moins un tour après celui-ci avant la Grande Finale."}
    </p>
  );
}

/** A table row for one seatmate. The whole left side is a button opening
 * their full record from past tournaments in a popup (read live, nothing
 * stored here). */
function SeatmateRow({
  name,
  isMe,
  right,
  onOpenHistory,
}: {
  name: string;
  isMe: boolean;
  right: React.ReactNode;
  onOpenHistory: (name: string) => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-lg bg-cream-row border border-separator px-4 py-2">
      <button
        type="button"
        onClick={() => onOpenHistory(name)}
        className="min-w-0 flex-1 text-left"
        aria-label={`Voir l'historique de ${name}`}
      >
        <span className="flex items-center gap-2">
          <span className="font-medium underline decoration-dotted decoration-caramel/50 underline-offset-2">
            {name}
          </span>
          {isMe && (
            <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-bold text-accent">
              toi
            </span>
          )}
        </span>
      </button>
      {right}
      <span aria-hidden className="text-lg leading-none text-caramel">
        ›
      </span>
    </li>
  );
}

type PlayerHistory = {
  available: boolean;
  tournaments?: number;
  totalPoints?: number;
  entries?: { tournoi: string; resultat: string; points: number }[];
  rank?: number | null;
};

const AVATAR_COLORS = ["#1565C0", "#E8850A", "#2E7D32", "#D32F2F", "#8A5A00", "#6A1B9A"];

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : name.slice(0, 2).toUpperCase();
}

function colorForName(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/** Un résultat ne compte comme victoire que s'il contient "vainqueur" sans
 * être un parcours de finaliste passé par le repêchage. */
function isVictory(resultat: string) {
  const r = resultat.toLowerCase();
  return r.includes("vainqueur") && !r.includes("finaliste");
}

function resultBadgeClass(resultat: string) {
  const r = resultat.toLowerCase();
  if (isVictory(resultat)) return "bg-gold/20 text-[#8a6d00]";
  if (r.includes("finaliste") && !r.includes("repê") && !r.includes("repe"))
    return "bg-silver/20 text-[#5a5a5a]";
  if (r.includes("demi") && !r.includes("repê") && !r.includes("repe"))
    return "bg-bronze/20 text-[#7a4a20]";
  return "bg-cream-card text-orange-label";
}

/** Popup façon palificup.fr : avatar, résumé, tableau des résultats passés —
 * lu en direct depuis le classement historique externe (rien n'est stocké
 * dans l'app de tournoi). */
function PlayerHistoryModal({ name, onClose }: { name: string | null; onClose: () => void }) {
  // Keyed by name so a stale response for a previously-opened player can
  // never flash before the current one has loaded.
  const [entry, setEntry] = useState<{ name: string; data: PlayerHistory } | null>(null);

  useEffect(() => {
    if (!name) return;
    let cancelled = false;
    fetch(`/api/players/history?name=${encodeURIComponent(name)}`)
      .then((res) => (res.ok ? res.json() : { available: false }))
      .catch(() => ({ available: false }))
      .then((data: PlayerHistory) => {
        if (!cancelled) setEntry({ name, data });
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  const loading = !name || entry?.name !== name;
  const history = loading ? null : entry.data;

  useEffect(() => {
    if (!name) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [name, onClose]);

  if (!name) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-accent bg-cream-alt p-6 shadow-xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-extrabold text-white"
              style={{ background: colorForName(name) }}
            >
              {getInitials(name)}
            </div>
            <div>
              <p className="text-lg font-extrabold text-ink leading-tight">{name}</p>
              {history?.available && history.rank != null && (
                <p className="text-sm font-bold text-accent">
                  🏅 N°{history.rank} français au Perudo
                </p>
              )}
              {history?.available && (history.tournaments ?? 0) > 0 && (
                <p className="text-sm text-caramel">
                  {history.totalPoints} pts (top 3) · {history.tournaments} tournoi
                  {(history.tournaments ?? 0) > 1 ? "s" : ""}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-2xl leading-none text-caramel hover:text-ink"
            aria-label="Fermer"
          >
            ×
          </button>
        </div>

        {loading && <p className="text-caramel text-sm text-center py-6">Chargement…</p>}

        {!loading && (!history || !history.available) && (
          <p className="text-caramel text-sm text-center py-6">Historique indisponible.</p>
        )}

        {!loading && history?.available && (history.tournaments ?? 0) === 0 && (
          <div className="text-center py-8">
            <div className="text-3xl mb-2">🎲</div>
            <p className="text-caramel text-sm">Premier tournoi !</p>
          </div>
        )}

        {!loading && history?.available && (history.entries?.length ?? 0) > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-accent/30">
                <th className="text-left py-1.5 text-xs font-bold uppercase tracking-wide text-orange-label">
                  Tournoi
                </th>
                <th className="text-left py-1.5 text-xs font-bold uppercase tracking-wide text-orange-label">
                  Résultat
                </th>
                <th className="text-right py-1.5 text-xs font-bold uppercase tracking-wide text-orange-label">
                  Points
                </th>
              </tr>
            </thead>
            <tbody>
              {history.entries!.map((e) => (
                <tr key={e.tournoi} className="border-b border-separator">
                  <td className="py-2 font-bold text-accent">{e.tournoi}</td>
                  <td className="py-2">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${resultBadgeClass(e.resultat)}`}
                    >
                      {e.resultat}
                    </span>
                  </td>
                  <td className="py-2 text-right font-bold text-ink">{e.points} pts</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-cream-alt border border-separator shadow-sm p-5">
      {children}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="flex flex-1 items-center justify-center">{children}</main>;
}

/* ───────────────────────── Pari sur le vainqueur ───────────────────────── */

function BetSection({
  bet,
  meId,
  onChanged,
}: {
  bet: BetInfo;
  meId: string;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(pickId: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/me/bet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pickId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erreur.");
        return;
      }
      setEditing(false);
      setQuery("");
      onChanged();
    } catch {
      setError("Impossible de contacter le serveur.");
    } finally {
      setSaving(false);
    }
  }

  const prizeText = bet.prize || "un lot";
  const box = "mb-6 rounded-lg border-2 border-accent/40 bg-cream-alt px-4 py-3";
  const title = (
    <p className="text-xs font-bold uppercase tracking-widest text-orange-label mb-1">
      🔮 Mon pari : qui va gagner ?
    </p>
  );

  if (bet.outcome === "won") {
    return (
      <div className="mb-6 rounded-lg border-2 border-gold bg-gold/15 px-4 py-3">
        {title}
        <p className="text-lg font-extrabold text-ink">🎁 Bien vu, tu as gagné un lot !</p>
        <p className="text-sm text-caramel">
          {bet.pick?.name} a remporté la Palificup. Va récupérer {bet.prize ? `ton lot (${bet.prize})` : "ton lot"}{" "}
          auprès de l&apos;organisation.
        </p>
      </div>
    );
  }
  if (bet.outcome === "lost") {
    return (
      <div className={box}>
        {title}
        <p className="font-semibold text-ink">Tu avais misé sur {bet.pick?.name}.</p>
        <p className="text-sm text-caramel">Pas cette fois… Rendez-vous à la prochaine édition !</p>
      </div>
    );
  }
  if (bet.locked) {
    return (
      <div className={box}>
        {title}
        <p className="font-semibold text-ink">
          {bet.pick ? `Tu as misé sur ${bet.pick.name}` : "Tu n'as pas parié"}
        </p>
        <p className="text-xs text-caramel mt-1">
          Paris fermés : les Poules sont terminées.{" "}
          {bet.pick && `Si ton joueur gagne la Grande Finale, tu repars avec ${prizeText} 🎁`}
        </p>
        <Link href="/paris" className="mt-1 inline-block text-xs font-semibold text-orange-label underline underline-offset-2">
          Voir le tableau des paris →
        </Link>
      </div>
    );
  }

  if (bet.pick && !editing) {
    return (
      <div className={box}>
        {title}
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold text-ink">Tu as misé sur {bet.pick.name}</p>
          <button
            onClick={() => setEditing(true)}
            className="shrink-0 rounded-lg border border-separator bg-white px-3 py-1.5 text-xs font-bold text-orange-label"
          >
            Changer
          </button>
        </div>
        <p className="text-xs text-caramel mt-1">
          Modifiable jusqu&apos;à la fin des Poules. S&apos;il gagne la Grande Finale, tu repars avec {prizeText} 🎁
        </p>
      </div>
    );
  }

  const q = normalize(query);
  const matches = q
    ? bet.candidates.filter((c) => normalize(c.name).includes(q) || normalize(c.team).includes(q))
    : [];

  return (
    <div className={box}>
      {title}
      <p className="text-sm text-caramel mb-2">
        Parie sur le vainqueur de la Palificup avant la fin des Poules. S&apos;il gagne, tu repars avec{" "}
        {prizeText} 🎁
      </p>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Tape le nom d'un joueur…"
        className="w-full rounded-lg border border-separator bg-white px-3 py-2 text-sm"
      />
      {matches.length > 0 && (
        <ul className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-separator bg-white">
          {matches.slice(0, 30).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                disabled={saving}
                onClick={() => choose(c.id)}
                className="flex w-full items-center justify-between gap-2 border-b border-separator px-3 py-2 text-left text-sm last:border-b-0 hover:bg-cream-row disabled:opacity-50"
              >
                <span className="font-medium">
                  {c.name}
                  {c.id === meId && <span className="text-caramel"> (toi)</span>}
                </span>
                {c.team && <span className="truncate text-xs text-caramel">{c.team}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q && matches.length === 0 && <p className="mt-2 text-xs text-caramel">Aucun joueur trouvé.</p>}
      <div className="mt-2 flex items-center justify-between">
        <Link href="/paris" className="text-xs font-semibold text-orange-label underline underline-offset-2">
          Voir qui est le plus choisi →
        </Link>
        {editing && (
          <button onClick={() => setEditing(false)} className="text-xs font-semibold text-caramel underline">
            Annuler
          </button>
        )}
      </div>
      {error && <p className="text-bad text-xs mt-1 font-medium">{error}</p>}
    </div>
  );
}

function normalize(s: string) {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/* ───────────────────────── Tuto première connexion ───────────────────────── */

const TUTO_KEY = (playerId: string) => `palificup_tuto_vu_${playerId}`;

function hasSeenTuto(playerId: string) {
  try {
    return window.localStorage.getItem(TUTO_KEY(playerId)) === "1";
  } catch {
    return true;
  }
}

function markTutoSeen(playerId: string) {
  try {
    window.localStorage.setItem(TUTO_KEY(playerId), "1");
  } catch {
    // Private browsing: the tuto will just show again next time.
  }
}

const TUTO_STEPS: { emoji: string; title: string; text: string }[] = [
  {
    emoji: "👋",
    title: "Bienvenue sur ton espace joueur",
    text: "Garde cette page ouverte pendant tout le tournoi : elle se met à jour toute seule à chaque tour.",
  },
  {
    emoji: "🎲",
    title: "Ta table",
    text: "Ici s'affichent ton numéro de table, les joueurs avec qui tu joues et les règles du tour (combien se qualifient). Ce sont les organisateurs qui saisissent les résultats.",
  },
  {
    emoji: "🕵️",
    title: "Espionne tes adversaires",
    text: "Touche le nom d'un joueur de ta table (souligné en pointillés) pour voir son classement français et ses résultats aux tournois précédents.",
  },
  {
    emoji: "🔮",
    title: "Parie sur le vainqueur",
    text: "Choisis le joueur qui, selon toi, va gagner la Palificup. Tu peux changer d'avis jusqu'à la fin des Poules. S'il gagne, tu repars avec un lot 🎁",
  },
  {
    emoji: "👥",
    title: "Ton équipe",
    text: "Rejoins ton équipe dans « Mon équipe » avant la fin des Poules : tes points comptent aussi pour le classement par équipe.",
  },
  {
    emoji: "🏆",
    title: "Classement, paris et règles",
    text: "En haut de la page : le classement en direct, le tableau des paris (qui est le plus choisi) et les règles du Perudo. Tu peux revoir ce tuto avec le bouton ❓ Tuto.",
  },
];

function Tutorial({
  name,
  betsEnabled,
  onClose,
}: {
  name: string;
  betsEnabled: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const steps = betsEnabled ? TUTO_STEPS : TUTO_STEPS.filter((s) => s.emoji !== "🔮");
  const current = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Tutoriel de l'espace joueur"
    >
      <div className="w-full max-w-sm rounded-2xl bg-cream-header p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-widest text-orange-label">
            Tuto · {step + 1}/{steps.length}
          </span>
          <button onClick={onClose} className="text-xs font-semibold text-caramel underline">
            Passer
          </button>
        </div>
        <p className="mb-2 text-4xl">{current.emoji}</p>
        <h2 className="mb-2 text-xl font-extrabold text-ink">
          {step === 0 ? `${current.title}, ${name.split(" ")[0]} !` : current.title}
        </h2>
        <p className="mb-6 text-sm leading-relaxed text-caramel">{current.text}</p>
        <div className="mb-4 flex justify-center gap-1.5">
          {steps.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full ${i === step ? "w-5 bg-accent" : "w-1.5 bg-separator"}`}
            />
          ))}
        </div>
        <div className="flex gap-2">
          {step > 0 && (
            <button
              onClick={() => setStep(step - 1)}
              className="flex-1 rounded-lg border border-separator bg-white py-2.5 text-sm font-bold text-orange-label"
            >
              ← Retour
            </button>
          )}
          <button
            onClick={() => (last ? onClose() : setStep(step + 1))}
            className="flex-1 rounded-lg bg-accent py-2.5 text-sm font-bold text-white hover:bg-[#c94400]"
          >
            {last ? "C'est parti ! 🎲" : "Suivant →"}
          </button>
        </div>
      </div>
    </div>
  );
}
