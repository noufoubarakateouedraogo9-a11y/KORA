import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { follows, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  targetUserId: z.string().uuid(),
});

/**
 * Bouton "S'abonner" style Instagram :
 * bascule entre abonné / non abonné et renvoie le nombre réel d'abonnés mis à jour.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Connectez-vous pour vous abonner." }, { status: 401 });
  }

  const limit = rateLimit(`follow:${user.id}:${clientIp(request)}`, { max: 40, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json({ error: "Trop d'actions. Patientez un instant." }, { status: 429 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Profil invalide." }, { status: 400 });
  }

  const { targetUserId } = parsed.data;
  if (targetUserId === user.id) {
    return NextResponse.json({ error: "Vous ne pouvez pas vous abonner à votre propre profil." }, { status: 400 });
  }

  const [target] = await db
    .select({ id: users.id, countryCode: users.countryCode })
    .from(users)
    .where(and(eq(users.id, targetUserId), ne(users.moderationStatus, "banned")))
    .limit(1);

  if (!target || target.countryCode !== user.countryCode) {
    return NextResponse.json({ error: "Ce profil n'est pas disponible." }, { status: 404 });
  }

  const [existing] = await db
    .select({ id: follows.id })
    .from(follows)
    .where(and(eq(follows.followerId, user.id), eq(follows.followingId, targetUserId)))
    .limit(1);

  let isFollowing: boolean;
  if (existing) {
    await db.delete(follows).where(eq(follows.id, existing.id));
    isFollowing = false;
  } else {
    await db
      .insert(follows)
      .values({ followerId: user.id, followingId: targetUserId })
      .onConflictDoNothing();
    isFollowing = true;
  }

  const [countRow, targetFollowsMe] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(follows)
      .where(eq(follows.followingId, targetUserId)),
    // Permet au bouton de passer en « Suivre en retour » si la personne me suit déjà.
    db
      .select({ id: follows.id })
      .from(follows)
      .where(and(eq(follows.followerId, targetUserId), eq(follows.followingId, user.id)))
      .limit(1),
  ]);

  return NextResponse.json({
    ok: true,
    isFollowing,
    isFollowedBy: targetFollowsMe.length > 0,
    followersCount: countRow[0]?.count ?? 0,
  });
}
