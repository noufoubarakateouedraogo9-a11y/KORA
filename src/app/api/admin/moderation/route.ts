import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getModerationOverview } from "@/lib/moderation";
import { isAdminUnlocked } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }
  return NextResponse.json({ accounts: await getModerationOverview() });
}

const actionSchema = z.object({
  userId: z.string().uuid(),
  action: z.enum(["reactivate", "reject_appeal", "restrict", "ban"]),
});

export async function PATCH(request: NextRequest) {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Action invalide." }, { status: 400 });

  const { userId, action } = parsed.data;
  const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!target) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

  if (action === "reactivate") {
    // Réactivation : la justification a été jugée recevable.
    await db
      .update(users)
      .set({
        moderationStatus: "active",
        restrictionReason: "",
        appealStatus: "approved",
        appealMessage: target.appealMessage ?? "",
        reportsBaseline: (target.reportsBaseline ?? 0),
      })
      .where(eq(users.id, userId));
    return NextResponse.json({ ok: true, moderationStatus: "active" });
  }

  if (action === "reject_appeal") {
    await db
      .update(users)
      .set({ appealStatus: "rejected" })
      .where(eq(users.id, userId));
    return NextResponse.json({ ok: true, moderationStatus: target.moderationStatus });
  }

  if (action === "restrict") {
    await db
      .update(users)
      .set({
        moderationStatus: "restricted",
        restrictionReason: "Compte restreint manuellement par la modération de l'agence.",
        appealStatus: "none",
        appealMessage: "",
      })
      .where(eq(users.id, userId));
    return NextResponse.json({ ok: true, moderationStatus: "restricted" });
  }

  // Ban définitif : aucune possibilité de revenir.
  await db
    .update(users)
    .set({
      moderationStatus: "banned",
      restrictionReason: "Bannissement définitif décidé par la modération de l'agence.",
      appealStatus: "none",
      appealMessage: "",
    })
    .where(eq(users.id, userId));
  return NextResponse.json({ ok: true, moderationStatus: "banned" });
}
