import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ambassadors, otpCodes, users } from "@/db/schema";
import { createSession, hashPassword } from "@/lib/security";
import { verifyFirebaseIdToken } from "@/lib/firebase-verify";
import { isAdult } from "@/lib/pricing";
import { LOCKED_COUNTRY_CODE } from "@/lib/countries";
import { findAmbassadorByRef } from "@/lib/ambassadors";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const baseSchema = z.object({
  idToken: z.string().min(40).max(4096),
});

const signupSchema = baseSchema.extend({
  mode: z.literal("signup"),
  name: z.string().trim().min(2).max(70),
  username: z.string().trim().min(2).max(35).optional().or(z.literal("")),
  gender: z.enum(["male", "female"]),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  countryCode: z.string().length(2).optional(),
  neighborhood: z.string().trim().min(1).max(80),
  profession: z.string().trim().min(1).max(100),
  bio: z.string().trim().max(600).optional(),
  ref: z.string().max(300).optional(),
});

const loginSchema = baseSchema.extend({
  mode: z.literal("login").optional(),
});

/**
 * Authentification Firebase (Google ou e-mail / mot de passe) reliée au compte Kora.
 *
 * - Le jeton est vérifié côté serveur via l'API officielle du projet Firebase.
 * - Le pays (Burkina Faso), l'âge 18+, le genre verrouillé et le lien de
 *   parrainage sont appliqués dans la base locale, comme pour l'inscription classique.
 * - Une session Kora est créée immédiatement (Firebase a déjà prouvé l'identité).
 */
export async function POST(request: NextRequest) {
  if (!rateLimit(`social:${clientIp(request)}`, { max: 8, windowMs: 60_000 }).ok) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  const raw = await request.json().catch(() => null);
  if (!raw) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const mode = raw.mode === "signup" ? "signup" : "login";
  const parsed = (mode === "signup" ? signupSchema : loginSchema).safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Informations incomplètes." },
      { status: 400 },
    );
  }

  const identity = await verifyFirebaseIdToken(parsed.data.idToken);
  if (!identity) {
    return NextResponse.json(
      { error: "Connexion Google/e-mail impossible. Réessayez." },
      { status: 401 },
    );
  }

  const email = identity.email;
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  // --- Compte déjà présent : connexion directe ---
  if (existing) {
    await db
      .update(users)
      .set({
        lastActiveAt: new Date(),
        isOnline: true,
        avatarUrl: existing.avatarUrl ?? identity.photoUrl,
      })
      .where(eq(users.id, existing.id));
    await createSession(existing.id);
    return NextResponse.json({ ok: true, userId: existing.id, provider: "firebase" });
  }

  // --- Nouveau compte : formulaire de profil requis ---
  if (mode !== "signup") {
    return NextResponse.json({
      ok: false,
      needsSignup: true,
      email,
      displayName: identity.displayName,
      photoUrl: identity.photoUrl,
    });
  }

  const input = parsed.data as z.infer<typeof signupSchema>;

  if (!isAdult(input.birthDate)) {
    return NextResponse.json(
      { error: "Âge minimum obligatoire : vous devez avoir au moins 18 ans." },
      { status: 400 },
    );
  }

  if ((input.countryCode ?? LOCKED_COUNTRY_CODE) !== LOCKED_COUNTRY_CODE) {
    return NextResponse.json(
      { error: "Pays de résidence verrouillé exclusivement sur le Burkina Faso." },
      { status: 400 },
    );
  }

  // Prise en compte du lien ou code d'inscription / parrainage (optionnel)
  const ambassador = await findAmbassadorByRef(input.ref);
  let ambassadorId: string | null = null;
  if (ambassador) {
    ambassadorId = ambassador.id;
    await db
      .update(ambassadors)
      .set({ visits: sql`${ambassadors.visits} + 1` })
      .where(eq(ambassadors.id, ambassador.id));
  }

  const displayName = input.name.trim() || identity.displayName || email.split("@")[0];
  const generatedUsername =
    (input.username || "").trim() ||
    displayName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_]/g, "_")
      .slice(0, 30);

  const [user] = await db
    .insert(users)
    .values({
      email,
      // Mot de passe local aléatoire : le mot de passe réel est géré par Firebase.
      passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
      name: displayName,
      username: generatedUsername,
      gender: input.gender,
      birthDate: input.birthDate,
      countryCode: LOCKED_COUNTRY_CODE,
      neighborhood: input.neighborhood.trim(),
      contactInfo: "",
      profession: input.profession.trim(),
      bio: input.bio?.trim() || "",
      avatarUrl: identity.photoUrl,
      ambassadorId,
      isVerified: true,
      isOnline: true,
      profileCompleted: true,
    })
    .returning();

  await db
    .update(otpCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(otpCodes.userId, user.id), isNull(otpCodes.consumedAt)));

  await createSession(user.id);
  return NextResponse.json({ ok: true, userId: user.id, provider: "firebase" });
}
