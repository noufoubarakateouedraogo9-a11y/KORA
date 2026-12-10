import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { stories, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { getActiveSubscription } from "@/lib/data";
import { blockIfRestricted } from "@/lib/moderation";
import type { StoryItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  // Stories actives pour le pays de l'utilisateur uniquement
  const rows = await db
    .select({
      story: stories,
      author: users,
    })
    .from(stories)
    .innerJoin(users, eq(stories.userId, users.id))
    .where(and(eq(stories.countryCode, user.countryCode), gte(stories.expiresAt, new Date())))
    .orderBy(
      sql`CASE WHEN ${users.boostedUntil} > NOW() THEN 0 ELSE 1 END`,
      desc(stories.createdAt),
    )
    .limit(30);

  const items: StoryItem[] = rows.map(({ story, author }) => ({
    id: story.id,
    userId: author.id,
    name: author.name,
    username: author.username || author.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
    avatarUrl: author.avatarUrl,
    neighborhood: author.neighborhood || "Somgandé",
    mediaUrl: story.mediaUrl,
    caption: story.caption || "",
    isBoosted: author.boostedUntil ? new Date(author.boostedUntil) > new Date() : false,
    createdAt: (story.createdAt ?? new Date()).toISOString(),
    isSelf: author.id === user.id,
  }));

  return NextResponse.json({ stories: items });
}

const createSchema = z.object({
  mediaUrl: z.string().url().or(z.string().startsWith("/api/media/")),
  caption: z.string().max(280).optional(),
});

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  const blocked = blockIfRestricted(user);
  if (blocked) return blocked;
  if (!(await getActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Abonnement mensuel requis.", requiresSubscription: true },
      { status: 402 },
    );
  }

  try {
    const body = createSchema.parse(await request.json());
    const expiresAt = new Date(Date.now() + 24 * 3600_000); // 24 heures

    const [story] = await db
      .insert(stories)
      .values({
        userId: user.id,
        mediaUrl: body.mediaUrl,
        caption: body.caption || "",
        countryCode: user.countryCode, // Cloisonnement strict
        expiresAt,
      })
      .returning();

    const storyItem: StoryItem = {
      id: story.id,
      userId: user.id,
      name: user.name,
      username: user.username,
      avatarUrl: user.avatarUrl,
      neighborhood: user.neighborhood,
      mediaUrl: story.mediaUrl,
      caption: story.caption || "",
      isBoosted: user.isBoosted,
      createdAt: (story.createdAt ?? new Date()).toISOString(),
      isSelf: true,
    };

    return NextResponse.json({ ok: true, story: storyItem });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Image de story invalide." }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Impossible de publier votre story." },
      { status: 500 },
    );
  }
}
