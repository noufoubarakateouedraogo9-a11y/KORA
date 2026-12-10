import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { hiddenProfiles, reports, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { evaluateReportsForUser, hasReported } from "@/lib/moderation";
import { getActiveSubscription } from "@/lib/data";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  reportedUserId: z.string().uuid(),
  reason: z.enum(["fake", "scam", "disrespect", "forbidden", "harassment"]),
  details: z.string().trim().max(600).optional(),
  alsoHide: z.boolean().optional(),
});

/** Signaler un compte (faux profil, arnaque, propos irrespectueux, contenu interdit, harcèlement). */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  if (!(await getActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Abonnement mensuel requis pour signaler.", requiresSubscription: true },
      { status: 402 },
    );
  }

  const limit = rateLimit(`report:${clientIp(request)}`, { max: 10, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json({ error: "Trop de signalements. Patientez une minute." }, { status: 429 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Signalement invalide." }, { status: 400 });
  }

  const { reportedUserId, reason, details, alsoHide } = parsed.data;
  if (reportedUserId === user.id) {
    return NextResponse.json({ error: "Vous ne pouvez pas vous signaler vous-même." }, { status: 400 });
  }

  const [target] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, reportedUserId))
    .limit(1);
  if (!target) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

  if (await hasReported(user.id, reportedUserId)) {
    return NextResponse.json(
      { error: "Vous avez déjà signalé ce compte. Notre équipe modération le traite." },
      { status: 409 },
    );
  }

  await db.insert(reports).values({
    reporterId: user.id,
    reportedUserId,
    reason,
    details: details ?? "",
  });

  if (alsoHide) {
    await db
      .insert(hiddenProfiles)
      .values({ userId: user.id, hiddenUserId: reportedUserId })
      .onConflictDoNothing();
  }

  const result = await evaluateReportsForUser(reportedUserId);

  return NextResponse.json({
    ok: true,
    moderationStatus: result.status,
    hidden: Boolean(alsoHide),
  });
}

/** Masquer / archiver un profil (ne plus voir la personne). */
export async function PUT(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const parsed = z
    .object({ hiddenUserId: z.string().uuid() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  if (parsed.data.hiddenUserId === user.id) {
    return NextResponse.json({ error: "Action impossible." }, { status: 400 });
  }

  await db
    .insert(hiddenProfiles)
    .values({ userId: user.id, hiddenUserId: parsed.data.hiddenUserId })
    .onConflictDoNothing();

  return NextResponse.json({ ok: true, hidden: true });
}

/** Annuler le masquage d'un profil. */
export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const hiddenUserId = request.nextUrl.searchParams.get("hiddenUserId") ?? "";
  if (!z.string().uuid().safeParse(hiddenUserId).success) {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  await db
    .delete(hiddenProfiles)
    .where(and(eq(hiddenProfiles.userId, user.id), eq(hiddenProfiles.hiddenUserId, hiddenUserId)));

  return NextResponse.json({ ok: true, hidden: false });
}
