import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { subscriptions } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { getPricing } from "@/lib/pricing";
import { getActiveSubscription } from "@/lib/data";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  channel: z.enum(["wave", "orange-money"]),
  paymentMessage: z
    .string()
    .trim()
    .min(5, "Collez le message de confirmation reçu après le dépôt.")
    .max(600, "Message trop long (600 caractères maximum)."),
});

/**
 * Le membre choisit son numéro épinglé, effectue le dépôt Wave / Orange Money,
 * puis colle ici le message de confirmation reçu. L'abonnement reste en attente
 * jusqu'à ce que l'administrateur approuve la demande.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const limit = rateLimit(`payment-confirm:${clientIp(request)}`, { max: 6, windowMs: 600_000 });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Trop de demandes. Réessayez dans quelques minutes." },
      { status: 429 },
    );
  }

  if (await getActiveSubscription(user.id)) {
    return NextResponse.json({ error: "Votre abonnement est déjà actif.", alreadyActive: true });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Demande invalide." },
      { status: 400 },
    );
  }

  const pricing = getPricing(user.gender, user.countryCode);
  const providerRef = `kora_${Date.now()}_${randomUUID().slice(0, 8)}`;

  // Une seule demande en attente à la fois : on réutilise la précédente.
  const [existing] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, user.id),
        eq(subscriptions.status, "pending"),
        eq(subscriptions.plan, "access-monthly"),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(subscriptions)
      .set({
        paymentMessage: parsed.data.paymentMessage,
        provider: parsed.data.channel,
        createdAt: new Date(),
      })
      .where(eq(subscriptions.id, existing.id));
    return NextResponse.json({ ok: true, pending: true, ref: existing.id });
  }

  await db.insert(subscriptions).values({
    userId: user.id,
    plan: "access-monthly",
    amount: pricing.amount.toFixed(2),
    currency: pricing.currency,
    status: "pending",
    provider: parsed.data.channel,
    providerRef,
    paymentMessage: parsed.data.paymentMessage,
  });

  return NextResponse.json({ ok: true, pending: true, ref: providerRef });
}

/** État de la demande de validation du membre (utilisé pour l'attente). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const [active] = await db
    .select({ id: subscriptions.id, expiresAt: subscriptions.expiresAt })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, user.id),
        eq(subscriptions.status, "active"),
        eq(subscriptions.plan, "access-monthly"),
        isNotNull(subscriptions.expiresAt),
      ),
    )
    .limit(1);

  if (active) return NextResponse.json({ state: "approved", expiresAt: active.expiresAt });

  const [pending] = await db
    .select({ id: subscriptions.id, createdAt: subscriptions.createdAt })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, user.id),
        eq(subscriptions.status, "pending"),
        eq(subscriptions.plan, "access-monthly"),
      ),
    )
    .orderBy(desc(subscriptions.createdAt))
    .limit(1);

  if (pending) return NextResponse.json({ state: "pending", since: pending.createdAt });

  return NextResponse.json({ state: "none" });
}
