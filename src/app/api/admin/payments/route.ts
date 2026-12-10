import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { subscriptions, users } from "@/db/schema";
import { isAdminUnlocked } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

/** Demandes d'abonnement en attente, avec nom, e-mail et message de dépôt du membre. */
export async function GET() {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }

  const rows = await db
    .select({
      id: subscriptions.id,
      amount: subscriptions.amount,
      currency: subscriptions.currency,
      provider: subscriptions.provider,
      status: subscriptions.status,
      paymentMessage: subscriptions.paymentMessage,
      requestedAt: subscriptions.createdAt,
      expiresAt: subscriptions.expiresAt,
      userId: users.id,
      name: users.name,
      email: users.email,
      gender: users.gender,
      neighborhood: users.neighborhood,
    })
    .from(subscriptions)
    .innerJoin(users, eq(subscriptions.userId, users.id))
    .where(eq(subscriptions.plan, "access-monthly"))
    .orderBy(desc(subscriptions.createdAt))
    .limit(100);

  return NextResponse.json({
    requests: rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      name: row.name,
      email: row.email,
      gender: row.gender,
      neighborhood: row.neighborhood,
      amount: row.amount,
      currency: row.currency,
      provider: row.provider,
      status: row.status,
      paymentMessage: row.paymentMessage ?? "",
      requestedAt: row.requestedAt?.toISOString?.() ?? null,
      expiresAt: row.expiresAt?.toISOString?.() ?? null,
    })),
  });
}

const actionSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["approve", "reject"]),
});

/** Vérification puis approbation manuelle : active l'abonnement 30 jours. */
export async function PATCH(request: NextRequest) {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });

  const [target] = await db
    .select({ id: subscriptions.id, status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.id, parsed.data.id))
    .limit(1);
  if (!target) return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });

  if (parsed.data.action === "approve") {
    const now = new Date();
    await db
      .update(subscriptions)
      .set({ status: "active", startedAt: now, expiresAt: new Date(now.getTime() + 30 * 86_400_000) })
      .where(eq(subscriptions.id, target.id));
    return NextResponse.json({ ok: true, status: "active" });
  }

  await db
    .update(subscriptions)
    .set({ status: "cancelled" })
    .where(eq(subscriptions.id, target.id));
  return NextResponse.json({ ok: true, status: "cancelled" });
}
