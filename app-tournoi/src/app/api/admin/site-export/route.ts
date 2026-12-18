import { NextRequest, NextResponse } from "next/server";
import { getConfig, setConfig } from "@/lib/config";
import { DEFAULT_SLOT, exportToSite, siteSheetId } from "@/lib/siteExport";
import { isAdmin } from "@/lib/session";

/** Current settings: which site Sheet, which tournament column. */
export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const config = await getConfig();
  return NextResponse.json({
    sheetId: siteSheetId(config.site_sheet_id),
    slot: Number(config.site_tournament_slot) || DEFAULT_SLOT,
  });
}

/**
 * Body { sheet?: string, slot?: number, apply?: boolean }. sheet/slot are
 * saved first. Without apply it's a dry run: nothing is written to the site.
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  try {
    if (typeof body?.sheet === "string" && body.sheet.trim()) {
      await setConfig("site_sheet_id", siteSheetId(body.sheet));
    }
    if (body?.slot !== undefined && body.slot !== "") {
      await setConfig("site_tournament_slot", String(Number(body.slot)));
    }
    const report = await exportToSite({ apply: body?.apply === true });
    return NextResponse.json(report);
  } catch (e) {
    const err = e as { code?: number; message?: string };
    const message =
      err.code === 403
        ? "L'appli n'a pas accès au Sheet du site : partage-le en « Éditeur » avec palificup-tournoi@palificup-tournoi.iam.gserviceaccount.com."
        : err.code === 404
          ? "Sheet introuvable : vérifie le lien."
          : (err.message ?? "Erreur.");
    return NextResponse.json({ error: message }, { status: err.code === 403 ? 403 : 400 });
  }
}
