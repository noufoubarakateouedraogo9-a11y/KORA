import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { subscriptions } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { activateSubscription } from "@/lib/payments-server";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (typeof body?.providerRef !== "string") {
    return NextResponse.json({ error: "Transaction invalide." }, { status: 400 });
  }

  const [pending] = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.providerRef, body.providerRef),
        eq(subscriptions.userId, user.id),
        eq(subscriptions.status, "pending"),
      ),
    )
    .limit(1);

  if (!pending) {
    return NextResponse.json({ error: "Transaction introuvable." }, { status: 404 });
  }

  await activateSubscription({
    userId: user.id,
    providerRef: pending.providerRef,
    provider: pending.provider || "wave",
    amount: Number(pending.amount),
    currency: pending.currency,
    plan: pending.plan,
  });

  return NextResponse.json({ ok: true, plan: pending.plan });
}
