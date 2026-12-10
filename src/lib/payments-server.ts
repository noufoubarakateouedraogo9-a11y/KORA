import "server-only";
import { and, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { subscriptions, users } from "@/db/schema";

export async function activateSubscription(options: {
  userId: string;
  providerRef: string;
  provider: string;
  amount: number;
  currency: string;
  plan?: string;
}) {
  const plan = options.plan || "access-monthly";

  return db.transaction(async (tx) => {
    // Si c'est un Boost de profil : on active le boost de 24h sur l'utilisateur
    if (plan === "profile-boost") {
      const boostedUntil = new Date(Date.now() + 24 * 3600_000);
      await tx
        .update(users)
        .set({ boostedUntil })
        .where(eq(users.id, options.userId));

      const [created] = await tx
        .insert(subscriptions)
        .values({
          userId: options.userId,
          plan: "profile-boost",
          amount: options.amount.toFixed(2),
          currency: options.currency,
          status: "active",
          provider: options.provider,
          providerRef: options.providerRef,
          startedAt: new Date(),
          expiresAt: boostedUntil,
        })
        .onConflictDoNothing()
        .returning();

      return created;
    }

    // Abonnement mensuel classique
    const [existing] = await tx
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.providerRef, options.providerRef))
      .limit(1);

    if (existing?.status === "active") return existing;

    const [active] = await tx
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, options.userId),
          eq(subscriptions.plan, "access-monthly"),
          eq(subscriptions.status, "active"),
          gte(subscriptions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (active) return active;

    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + 30 * 86_400_000);

    if (existing) {
      const [updated] = await tx
        .update(subscriptions)
        .set({
          status: "active",
          provider: options.provider,
          amount: options.amount.toFixed(2),
          currency: options.currency,
          startedAt,
          expiresAt,
        })
        .where(eq(subscriptions.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await tx
      .insert(subscriptions)
      .values({
        userId: options.userId,
        plan: "access-monthly",
        amount: options.amount.toFixed(2),
        currency: options.currency,
        status: "active",
        provider: options.provider,
        providerRef: options.providerRef,
        startedAt,
        expiresAt,
      })
      .returning();

    return created;
  });
}
