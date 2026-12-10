import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { photos, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { getActiveSubscription } from "@/lib/data";
import { blockIfRestricted } from "@/lib/moderation";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Photos uniquement : aucune vidéo (mp4/webm) acceptée à la publication.
const SAFE_MEDIA =
  /^(\/api\/media\/[a-f0-9-]+\.(jpg|png|webp)|https:\/\/res\.cloudinary\.com\/.+)$/;

const createSchema = z.object({
  mediaUrl: z.string().regex(SAFE_MEDIA, "Média invalide."),
  caption: z.string().trim().max(300).optional(),
});

/** Publier une photo / vidéo sur la grille du profil. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const blocked = blockIfRestricted(user);
  if (blocked) return blocked;

  const limit = rateLimit(`post:${clientIp(request)}`, { max: 20, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json({ error: "Trop de publications. Patientez une minute." }, { status: 429 });
  }

  if (!(await getActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Abonnement mensuel requis pour publier.", requiresSubscription: true },
      { status: 402 },
    );
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Publication invalide." },
      { status: 400 },
    );
  }

  const [last] = await db
    .select({ position: photos.position })
    .from(photos)
    .where(eq(photos.userId, user.id))
    .orderBy(desc(photos.position))
    .limit(1);

  const [created] = await db
    .insert(photos)
    .values({
      userId: user.id,
      url: parsed.data.mediaUrl,
      caption: parsed.data.caption ?? "",
      position: (last?.position ?? 0) + 1,
    })
    .returning();

  return NextResponse.json({
    ok: true,
    post: { id: created.id, url: created.url, caption: created.caption ?? "" },
  });
}

/** Supprimer une de ses propres publications. */
export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const postId = request.nextUrl.searchParams.get("postId") ?? "";
  if (!z.string().uuid().safeParse(postId).success) {
    return NextResponse.json({ error: "Publication invalide." }, { status: 400 });
  }

  await db.delete(photos).where(and(eq(photos.id, postId), eq(photos.userId, user.id)));
  return NextResponse.json({ ok: true });
}

/** Grille de publications d'un profil (photos uniquement). */
export async function GET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get("userId") ?? "";
  if (!z.string().uuid().safeParse(userId).success) {
    return NextResponse.json({ error: "Profil invalide." }, { status: 400 });
  }

  const [author] = await db
    .select({ moderationStatus: users.moderationStatus })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!author || author.moderationStatus === "banned") {
    return NextResponse.json({ posts: [] });
  }

  const rows = await db
    .select()
    .from(photos)
    .where(eq(photos.userId, userId))
    .orderBy(desc(photos.position))
    .limit(60);

  return NextResponse.json({
    posts: rows.map((row) => ({
      id: row.id,
      url: row.url,
      caption: row.caption ?? "",
      createdAt: (row.createdAt ?? new Date()).toISOString(),
    })),
  });
}
