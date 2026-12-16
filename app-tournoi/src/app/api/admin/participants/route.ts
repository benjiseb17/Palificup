import { NextRequest, NextResponse } from "next/server";
import { syncParticipants } from "@/lib/participants";
import { getRounds } from "@/lib/rounds";
import { isAdmin } from "@/lib/session";

/**
 * Body { apply?: boolean, removeMissing?: boolean }. Without apply it's a
 * dry run: the report says what would change, nothing is written.
 */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  try {
    const report = await syncParticipants({
      apply: body?.apply === true,
      removeMissing: body?.removeMissing === true,
      tournamentStarted: (await getRounds()).length > 0,
    });
    return NextResponse.json(report);
  } catch (e) {
    const err = e as { code?: number; message?: string };
    const message =
      err.code === 403
        ? "L'appli n'a pas accès au Sheet des participants : partage-le (lecteur) avec le compte de service de l'appli."
        : (err.message ?? "Erreur.");
    return NextResponse.json({ error: message }, { status: err.code === 403 ? 403 : 400 });
  }
}
