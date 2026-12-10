import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { likes, matches, photos, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { getFeedProfiles, profileFromUser } from "@/lib/data";
import { isAdult } from "@/lib/pricing";

export const dynamic = "force-dynamic";

import { LOCKED_COUNTRY_CODE } from "@/lib/countries";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  const params = request.nextUrl.searchParams;
  const search = params.get("search")?.slice(0, 80) ?? "";
  const ageValue = Number(params.get("age") ?? 0);
  const neighborhood = params.get("neighborhood")?.slice(0, 80) ?? "";
  const offset = Math.max(0, Number(params.get("offset") ?? 0));
  const genderParam = params.get("gender");
  const gender =
    genderParam === "male" || genderParam === "female" ? genderParam : "all";

  // Cloisonnement strict : exclusivement Burkina Faso (BF)
  const countryCode = LOCKED_COUNTRY_CODE;

  const result = await getFeedProfiles({
    currentUserId: user?.id ?? null,
    countryCode,
    search,
    age: ageValue,
    gender,
    neighborhood,
    offset,
    limit: 8,
  });

  return NextResponse.json(result);
}

const updateSchema = z.object({
  name: z.string().trim().min(2).max(70),
  username: z.string().trim().min(2).max(35).optional(),
  countryCode: z.string().length(2),
  city: z.string().trim().max(80).default(""),
  neighborhood: z.string().trim().max(80).default(""),
  contactInfo: z.string().trim().max(120).default(""),
  profession: z.string().trim().min(2).max(100),
  bio: z.string().trim().min(10).max(600),
  storyNote: z.string().trim().max(60).optional(),
  themePreference: z.enum(["dark", "light"]).optional(),
  avatarUrl: z.string().max(2000).optional().nullable(),
  photos: z.array(z.string().max(2000)).max(9).optional(),
});

export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  try {
    const input = updateSchema.parse(await request.json());
    if (!isAdult(user.birthDate)) {
      return NextResponse.json({ error: "Vous devez avoir 18 ans." }, { status: 400 });
    }

    if (input.countryCode !== LOCKED_COUNTRY_CODE) {
      return NextResponse.json(
        { error: "Le pays de résidence est verrouillé exclusivement sur le Burkina Faso." },
        { status: 403 },
      );
    }

    const mediaUrls = input.photos?.length
      ? input.photos
      : input.avatarUrl
      ? [input.avatarUrl]
      : [];

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          name: input.name,
          username: input.username || user.username,
          countryCode: LOCKED_COUNTRY_CODE,
          city: input.city,
          neighborhood: input.neighborhood || user.neighborhood,
          contactInfo: input.contactInfo,
          profession: input.profession,
          bio: input.bio,
          storyNote: input.storyNote ?? user.storyNote,
          themePreference: input.themePreference ?? user.themePreference,
          avatarUrl: mediaUrls[0] ?? user.avatarUrl,
          profileCompleted: true,
          lastActiveAt: new Date(),
        })
        .where(eq(users.id, user.id));

      if (mediaUrls.length) {
        await tx.delete(photos).where(eq(photos.userId, user.id));
        await tx
          .insert(photos)
          .values(
            mediaUrls.map((url, position) => ({
              userId: user.id,
              url,
              position,
            })),
          );
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Veuillez vérifier les informations de votre profil." },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Le profil n'a pas pu être enregistré." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  // Coups de cœur et matchs
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const likedRows = await db
    .select()
    .from(likes)
    .where(and(eq(likes.toUserId, user.id), eq(likes.isLike, true)));

  const likedIds = likedRows.map((row) => row.fromUserId);
  const rows = likedIds.length
    ? await db
        .select()
        .from(users)
        .where(
          and(
            inArray(users.id, likedIds),
            eq(users.countryCode, user.countryCode),
            ne(users.id, user.id),
          ),
        )
    : [];

  const matchRows = await db
    .select()
    .from(matches)
    .where(or(eq(matches.userOneId, user.id), eq(matches.userTwoId, user.id)));

  return NextResponse.json({
    profiles: rows.map((row) => profileFromUser(row)),
    matchIds: matchRows.map((row) =>
      row.userOneId === user.id ? row.userTwoId : row.userOneId,
    ),
  });
}
