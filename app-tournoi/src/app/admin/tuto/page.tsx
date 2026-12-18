import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { isAdmin } from "@/lib/session";
import TutoGate from "./TutoGate";

export const metadata = { title: "Tuto admin — Palificup" };

const PLAYERS_SHEET =
  "https://docs.google.com/spreadsheets/d/1isd3CRWGqrqxahn1QEEhDtVgdv_68LKBQ6oS3YW-nTI/edit";
const PARTICIPANTS_SHEET =
  "https://docs.google.com/spreadsheets/d/1yza-Ux2c4fpBX48YaWY4nh0SX07wv-r3DI-wblHsS8M/edit";
const SITE_SHEET = "https://docs.google.com/spreadsheets/d/15BytAPIuorEXO4-7cxBd6QfYqQfhS_TpDdf34PTWkjg/edit";

type Step = { title: string; body: React.ReactNode };

function Part({
  id,
  emoji,
  title,
  when,
  steps,
}: {
  id: string;
  emoji: string;
  title: string;
  when: string;
  steps: Step[];
}) {
  return (
    <section id={id} className="scroll-mt-24 rounded-xl border border-separator bg-cream-alt p-5 shadow-sm">
      <h2 className="text-xl font-extrabold text-ink">
        {emoji} {title}
      </h2>
      <p className="mb-4 text-sm font-semibold text-orange-label">{when}</p>
      <ol className="flex flex-col gap-4">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-black text-white">
              {i + 1}
            </span>
            <div className="text-sm leading-relaxed text-ink">
              <p className="font-bold">{s.title}</p>
              <div className="text-caramel">{s.body}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 rounded-lg border border-gold/50 bg-gold/10 px-3 py-2 text-ink">💡 {children}</p>
  );
}

function Warn({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 rounded-lg border border-bad/40 bg-bad/10 px-3 py-2 text-ink">⚠️ {children}</p>;
}

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="font-semibold text-accent underline underline-offset-2">
    {children}
  </a>
);

const B = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded bg-white px-1.5 py-0.5 font-semibold text-ink shadow-sm">{children}</span>
);

export default async function AdminTutoPage() {
  // Same admin password as the dashboard (session cookie).
  if (!(await isAdmin())) return <TutoGate />;

  return (
    <>
      <SiteHeader
        subtitle="Admin — Tuto"
        right={
          <Link href="/admin" className="text-sm font-semibold text-orange-label underline underline-offset-2">
            ← Retour à l&apos;admin
          </Link>
        }
      />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-8">
        <div>
          <h1 className="text-2xl font-black text-ink">📖 Tuto organisateur</h1>
          <p className="mt-1 text-caramel">
            Tout le déroulé de la Palificup, de la liste des inscrits jusqu&apos;au classement du site.
          </p>
          <nav className="mt-3 flex flex-wrap gap-2 text-sm">
            <a href="#avant" className="rounded-full bg-cream-card px-3 py-1 font-semibold text-orange-label">
              1. Avant le tournoi
            </a>
            <a href="#pendant" className="rounded-full bg-cream-card px-3 py-1 font-semibold text-orange-label">
              2. Pendant le tournoi
            </a>
            <a href="#apres" className="rounded-full bg-cream-card px-3 py-1 font-semibold text-orange-label">
              3. Fin du tournoi et export
            </a>
          </nav>
        </div>

        <section className="rounded-xl border border-separator bg-white p-5 text-sm shadow-sm">
          <p className="mb-2 font-bold text-ink">🗂️ Les 3 Google Sheets</p>
          <ul className="flex flex-col gap-1 text-caramel">
            <li>
              <A href={PARTICIPANTS_SHEET}>Participants Palificup</A> : rempli automatiquement par HelloAsso (un
              billet = une ligne). L&apos;appli le lit seulement.
            </li>
            <li>
              <A href={PLAYERS_SHEET}>Palificup Tournoi</A> : le « cerveau » de l&apos;appli (onglets Players, Config,
              Rounds, Seats). C&apos;est ici qu&apos;on coche les présents.
            </li>
            <li>
              <A href={SITE_SHEET}>Classement_Perudo_2026</A> : le classement de palificup.fr (onglets Saisie,
              Classement, Import T6). L&apos;appli y envoie les résultats à la fin.
            </li>
          </ul>
        </section>

        <Part
          id="avant"
          emoji="📋"
          title="1. Avant le tournoi : participants et inscriptions"
          when="Les jours qui précèdent, puis à l'accueil le jour J"
          steps={[
            {
              title: "Importer les inscrits HelloAsso",
              body: (
                <>
                  Admin → section <B>📋 Participants Palificup</B> : clique <B>1. Voir la nouvelle liste</B>, vérifie
                  l&apos;aperçu, puis <B>2. Remplacer la liste des joueurs</B>. L&apos;onglet Players est remplacé :
                  prénom + nom + équipe, numérotés dans l&apos;ordre des billets.
                  <Tip>
                    Un billet = un joueur. Si quelqu&apos;un a pris plusieurs billets à son nom, ils deviennent
                    « Nom (2) », « Nom (3) » : renomme-les dans l&apos;onglet Players dès que tu connais les vrais
                    noms (sinon ils ne seront pas envoyés au classement du site).
                  </Tip>
                  <Warn>
                    L&apos;import est refusé si un tirage a déjà eu lieu : réinitialise d&apos;abord le tournoi (section
                    « Nouveau tournoi » en bas de l&apos;admin). Refais l&apos;import quelques jours avant pour avoir les
                    derniers billets, et renomme les « (2) » après le dernier import.
                  </Warn>
                </>
              ),
            },
            {
              title: "Vérifier le format du tournoi",
              body: (
                <>
                  Admin → <B>Lancer le tournoi</B> → <B>⚙️ Configuration avancée</B> : code du tournoi (que les
                  joueurs tapent pour se connecter), joueurs par table, qualifiés par tour, repêchage. L&apos;aperçu
                  indique combien de tables seront créées.
                </>
              ),
            },
            {
              title: "Préparer les paris (optionnel)",
              body: (
                <>
                  Section <B>🔮 Paris sur le vainqueur</B> : active ou coupe les paris et écris le lot. Les joueurs
                  parient depuis leur espace jusqu&apos;à la fin des poules ; le tableau public est sur{" "}
                  <Link href="/paris" className="font-semibold text-accent underline">
                    /paris
                  </Link>
                  .
                </>
              ),
            },
            {
              title: "Jour J, à l'accueil : pointer les présents",
              body: (
                <>
                  Dans <A href={PLAYERS_SHEET}>Palificup Tournoi</A> → onglet Players : décoche d&apos;abord toutes
                  les cases « present » (restes des tests), puis coche chaque joueur à son arrivée (scan du billet,
                  bracelet).
                  <Tip>
                    Seuls les joueurs cochés sont tirés au sort. Un joueur non coché qui se connecte voit un message
                    lui demandant de passer à l&apos;accueil.
                  </Tip>
                </>
              ),
            },
            {
              title: "Donner l'accès aux joueurs",
              body: (
                <>
                  Les joueurs vont sur <b>tournoi.palificup.fr</b>, tapent le code du tournoi et choisissent leur nom.
                  Un tuto s&apos;affiche à leur première connexion. Ils y verront leur table dès le tirage.
                </>
              ),
            },
          ]}
        />

        <Part
          id="pendant"
          emoji="🎲"
          title="2. Pendant le tournoi : gestion"
          when="De l'ouverture à la Grande Finale"
          steps={[
            {
              title: "Lancer le tirage",
              body: (
                <>
                  Ouvre <B>📽️ Projection</B> sur l&apos;écran de la salle et clique <B>🎲 Lancer le tournoi</B> (ou
                  depuis la section « Lancer le tournoi » de l&apos;admin). Vérifie le nombre de présents affiché :
                  les non-pointés sont exclus. Les tables des Poules s&apos;affichent avec une animation, et chaque
                  joueur voit la sienne sur son téléphone.
                </>
              ),
            },
            {
              title: "Un retardataire arrive après le tirage",
              body: (
                <>
                  Section <B>Phase de Poules</B> → <B>➕ Ajouter un retardataire</B> : tape son nom (ou choisis-le
                  s&apos;il est déjà inscrit) et choisis une table de poule sans résultat. Cocher sa case
                  « present » après coup ne suffit pas.
                </>
              ),
            },
            {
              title: "Saisir les résultats de chaque table",
              body: (
                <>
                  Dans l&apos;admin, clique sur une table (Poules, Tableau A, Tableau B, Grande Finale) : le formulaire
                  s&apos;ouvre, choisis la place de chaque joueur (1er, 2e…) puis <B>Valider</B>. La table suivante
                  en attente s&apos;ouvre toute seule.
                  <Tip>
                    Erreur de saisie ? Rouvre la table et clique <B>Modifier le résultat</B>. Si le tour suivant est
                    déjà généré, la correction ne déplace pas les joueurs déjà placés : vérifie à la main.
                  </Tip>
                </>
              ),
            },
            {
              title: "Générer le tour suivant",
              body: (
                <>
                  Dès qu&apos;un tour est complet, clique <B>🎲 Générer le tour suivant</B> sur la Projection : il
                  crée tout ce qui est prêt d&apos;un coup (Tableau A et B après les poules, Quart → Demi…, puis{" "}
                  <B>🏆 Générer la Grande Finale</B> quand les deux tableaux sont finis). Les nouvelles tables
                  s&apos;affichent à l&apos;écran et sur les téléphones.
                </>
              ),
            },
            {
              title: "Suivre le classement",
              body: (
                <>
                  <Link href="/classement" className="font-semibold text-accent underline">
                    /classement
                  </Link>{" "}
                  affiche les joueurs au fur et à mesure de leur élimination, avec leurs points définitifs (Quart A
                  30, Demi A 50, Quart repêchage 10, Demi repêchage 40, Finale repêchage 50, finalistes 70/90,
                  vainqueur 150/170). Les paris se verrouillent tout seuls à la fin des poules.
                </>
              ),
            },
          ]}
        />

        <Part
          id="apres"
          emoji="🏆"
          title="3. Fin du tournoi et export des résultats"
          when="Juste après la Grande Finale"
          steps={[
            {
              title: "Saisir le résultat de la Grande Finale",
              body: (
                <>
                  Dans l&apos;admin, section <B>Grande Finale</B> : saisis 1er, 2e, 3e et valide. Sur la Projection, le
                  podium animé se lance tout seul (top 5, podium, pluie de dés). Boutons <B>↻ Rejouer</B> et{" "}
                  <B>Voir les tables</B> en haut à droite.
                </>
              ),
            },
            {
              title: "Clôturer le tournoi",
              body: (
                <>
                  Clique <B>🏁 Clôturer le tournoi</B> (Projection ou admin). Le classement de la soirée devient
                  définitif pour tout le monde, et les paris gagnants sont affichés sur /paris.
                </>
              ),
            },
            {
              title: "Envoyer les résultats au classement du site",
              body: (
                <>
                  Admin → section <B>🌐 Envoyer les résultats au site</B> (lien du Sheet et « T6 » déjà remplis) :
                  <br />
                  <b>a.</b> <B>1. Aperçu de l&apos;export</B> : vérifie les ⚠️ s&apos;il y en a.
                  <br />
                  <b>b.</b> <B>2. Envoyer au site</B>.
                  <br />
                  L&apos;appli remplit l&apos;onglet <i>Import T6</i> (nom + résultat) et ajoute les nouveaux joueurs
                  en bas de <i>Saisie</i> ; les formules du Sheet calculent les points. palificup.fr/classement se
                  met à jour en quelques minutes.
                  <Tip>
                    « Noms proches d&apos;un joueur déjà au classement » (ex. Matt Babak ↔ Matthieu Babak) : c&apos;est
                    sûrement la même personne. Corrige le nom dans l&apos;onglet Players pour qu&apos;il soit
                    identique, relance l&apos;aperçu, puis envoie. Un joueur déjà connu garde toujours une seule
                    ligne.
                  </Tip>
                  <Tip>
                    On peut renvoyer autant de fois que nécessaire : chaque envoi remplace le précédent dans Import
                    T6.
                  </Tip>
                </>
              ),
            },
            {
              title: "Vérifier sur le site",
              body: (
                <>
                  Ouvre{" "}
                  <A href="https://palificup.fr/classement.html">palificup.fr/classement</A> : les joueurs du soir
                  apparaissent avec leur résultat T6 dans leur historique.
                </>
              ),
            },
            {
              title: "Pour la prochaine édition",
              body: (
                <>
                  Admin → <B>Nouveau tournoi</B> → <B>Réinitialiser le tournoi</B> (efface tables, résultats et paris,
                  garde les joueurs). Le prochain tournoi utilisera la colonne T7 du classement : il faudra
                  l&apos;ajouter dans le Sheet du site avant (comme T6).
                </>
              ),
            },
          ]}
        />
      </main>
    </>
  );
}
