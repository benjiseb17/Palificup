import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { readExternalTab } from "@/lib/sheets";
import { siteSheetId } from "@/lib/siteExport";

/**
 * Public data for the palificup.fr classement page, read from the
 * Classement_Perudo Sheet with the app's service account — so the Sheet
 * itself no longer needs to be published on the web. Only what the page
 * shows is returned: rank, name, official points, tournaments played, and
 * each player's result/points per tournament.
 */

const ALLOWED_ORIGINS = ["https://palificup.fr", "https://www.palificup.fr"];

function cors(origin: string | null): Record<string, string> {
  const allowed =
    origin && (ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin));
  return allowed ? { "Access-Control-Allow-Origin": origin!, Vary: "Origin" } : { Vary: "Origin" };
}

export async function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

const int = (v: string | undefined) => parseInt(String(v ?? "").replace(/\s/g, ""), 10) || 0;

export async function GET(req: Request) {
  const headers = cors(req.headers.get("origin"));
  try {
    const spreadsheetId = siteSheetId((await getConfig()).site_sheet_id);
    if (!spreadsheetId) throw new Error("Sheet du classement non configuré");
    const [classement, saisie] = await Promise.all([
      readExternalTab<Record<string, string>>(spreadsheetId, "Classement"),
      readExternalTab<Record<string, string>>(spreadsheetId, "Saisie"),
    ]);

    const players = classement
      .map((r) => ({
        rank: int(r["Rang"]),
        name: (r["Joueur"] ?? "").trim(),
        points: int(r["Total Officiel (Top 3)"]),
        tournaments: int(r["Tournois joués"]),
      }))
      .filter((p) => p.name);

    // Tournaments = every "Résultat Tn" column followed by "Points Tn".
    const slots = Object.keys(saisie[0] ?? {})
      .map((h) => /^Résultat T(\d+)$/.exec(h)?.[1])
      .filter((n): n is string => Boolean(n))
      .sort((a, b) => Number(a) - Number(b));
    const history: Record<string, { t: string; r: string; p: number }[]> = {};
    for (const row of saisie) {
      const name = (row["Joueur"] ?? "").trim();
      if (!name) continue;
      const entries = slots
        .map((n) => ({ t: `T${n}`, r: (row[`Résultat T${n}`] ?? "").trim(), p: int(row[`Points T${n}`]) }))
        .filter((e) => e.r && e.p > 0);
      if (entries.length) history[name] = entries;
    }

    if (players.length === 0) throw new Error("Classement vide");
    return NextResponse.json(
      { players, history },
      {
        headers: {
          ...headers,
          // Same for every visitor: served by the CDN, refreshed at most once a minute.
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
        },
      }
    );
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message ?? "Erreur" },
      { status: 502, headers: { ...headers, "Cache-Control": "no-store" } }
    );
  }
}
