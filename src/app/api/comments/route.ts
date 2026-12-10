import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { comments, users } from "@/db/schema";
import { blockIfRestricted } from "@/lib/moderation";
import { getCurrentUser } from "@/lib/security";
import { getActiveSubscription } from "@/lib/data";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const targetUserId = request.nextUrl.searchParams.get("targetUserId") ?? "";
  if (!z.string().uuid().safeParse(targetUserId).success) {
    return NextResponse.json({ error: "Profil invalide." }, { status: 400 });
  }

  const rows = await db
    .select({ comment: comments, author: users })
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(eq(comments.targetUserId, targetUserId))
    .orderBy(desc(comments.createdAt))
    .limit(30);

  return NextResponse.json({
    comments: rows
      .map(({ comment, author }) => ({
        id: comment.id,
        authorId: author.id,
        authorName: author.name,
        authorUsername: author.username || author.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
        authorAvatarUrl: author.avatarUrl,
        content: comment.content,
        createdAt: (comment.createdAt ?? new Date()).toISOString(),
      }))
      .reverse(),
  });
}

const createSchema = z.object({
  targetUserId: z.string().uuid(),
  content: z.string().trim().min(1).max(500),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  const blocked = blockIfRestricted(user);
  if (blocked) return blocked;
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const limit = rateLimit(`comment:${user.id}:${clientIp(request)}`, { max: 20, windowMs: 60_000 });
  if (!limit.ok) return NextResponse.json({ error: "Trop de commentaires. Patientez." }, { status: 429 });

  const active = await getActiveSubscription(user.id);
  if (!active) {
    return NextResponse.json(
      { error: "Abonnement mensuel requis pour commenter.", requiresSubscription: true },
      { status: 402 },
    );
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Commentaire invalide." }, { status: 400 });

  const [target] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, parsed.data.targetUserId), eq(users.isVerified, true)))
    .limit(1);

  if (!target || target.countryCode !== user.countryCode) {
    return NextResponse.json({ error: "Profil introuvable dans votre pays." }, { status: 403 });
  }

  const [created] = await db
    .insert(comments)
    .values({
      authorId: user.id,
      targetUserId: target.id,
      content: parsed.data.content,
    })
    .returning();

  return NextResponse.json({
    ok: true,
    comment: {
      id: created.id,
      authorId: user.id,
      authorName: user.name,
      authorUsername: user.username,
      authorAvatarUrl: user.avatarUrl,
      content: created.content,
      createdAt: (created.createdAt ?? new Date()).toISOString(),
    },
  });
}
