import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { likes, matches, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { getActiveSubscription } from "@/lib/data";

export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  if (!(await getActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Abonnement mensuel requis.", requiresSubscription: true },
      { status: 402 },
    );
  }
  try {
    const input = z.object({ toUserId: z.string().uuid(), isLike: z.boolean() }).parse(await request.json());
    if (input.toUserId === user.id) return NextResponse.json({ error: "Action impossible." }, { status: 400 });
    const [target] = await db.select().from(users).where(eq(users.id, input.toUserId)).limit(1);
    if (!target || target.countryCode !== user.countryCode || !target.isVerified) {
      return NextResponse.json({ error: "Ce profil n'est pas disponible dans votre pays." }, { status: 403 });
    }
    await db.insert(likes).values({ fromUserId: user.id, toUserId: target.id, isLike: input.isLike })
      .onConflictDoUpdate({ target: [likes.fromUserId, likes.toUserId], set: { isLike: input.isLike, createdAt: new Date() } });

    let matched = false;
    if (input.isLike) {
      const [reciprocal] = await db.select().from(likes).where(and(
        eq(likes.fromUserId, target.id), eq(likes.toUserId, user.id), eq(likes.isLike, true),
      )).limit(1);
      if (reciprocal) {
        const [one, two] = [user.id, target.id].sort();
        await db.insert(matches).values({ userOneId: one, userTwoId: two }).onConflictDoNothing();
        matched = true;
      }
    }
    return NextResponse.json({ ok: true, matched });
  } catch {
    return NextResponse.json({ error: "L'action n'a pas pu être enregistrée." }, { status: 400 });
  }
}
