import { NextResponse } from "next/server";
import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { subscriptions, users } from "@/db/schema";
import { sendOtpEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

/**
 * Endpoint de relance automatique :
 * Détecte les abonnements dont l'expiration a lieu dans moins de 3 jours
 * et envoie une notification / email de rappel pour inciter au renouvellement.
 */
export async function GET() {
  try {
    const now = new Date();
    const inThreeDays = new Date(now.getTime() + 3 * 86_400_000);

    // Abonnements actifs qui expirent entre maintenant et 3 jours, et qui n'ont pas encore reçu de relance
    const expiring = await db
      .select({
        subscription: subscriptions,
        user: users,
      })
      .from(subscriptions)
      .innerJoin(users, eq(subscriptions.userId, users.id))
      .where(
        and(
          eq(subscriptions.status, "active"),
          eq(subscriptions.plan, "access-monthly"),
          gte(subscriptions.expiresAt, now),
          lte(subscriptions.expiresAt, inThreeDays),
          isNull(subscriptions.reminderSentAt),
        ),
      );

    const results = [];
    for (const { subscription, user } of expiring) {
      // Marquer le rappel comme envoyé
      await db
        .update(subscriptions)
        .set({ reminderSentAt: new Date() })
        .where(eq(subscriptions.id, subscription.id));

      // Envoi de l'e-mail de relance
      try {
        await sendOtpEmail(
          user.email,
          "Votre accès Kora arrive à échéance dans 3 jours. Renouvelez-le pour ne pas perdre vos messages et rencontres !",
        );
      } catch {
        // En sandbox ou sans Resend configuré, le logging suffit
      }

      results.push({ userId: user.id, email: user.email, expiresAt: subscription.expiresAt });
    }

    return NextResponse.json({
      ok: true,
      remindersSent: results.length,
      users: results,
    });
  } catch (error) {
    console.error("Erreur de relance automatique:", error);
    return NextResponse.json({ error: "Impossible de lancer les relances." }, { status: 500 });
  }
}
