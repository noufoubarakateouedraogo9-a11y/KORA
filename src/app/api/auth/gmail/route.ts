import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ambassadors, otpCodes, users } from "@/db/schema";
import { generateOtp, hashPassword, sha256 } from "@/lib/security";
import { isAdult } from "@/lib/pricing";
import { LOCKED_COUNTRY_CODE } from "@/lib/countries";
import { sendOtpEmail, otpResponse } from "@/lib/email";
import { findAmbassadorByRef } from "@/lib/ambassadors";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const loginGmailSchema = z.object({
  intent: z.literal("login"),
  email: z
    .string()
    .email()
    .max(254)
    .transform((v) => v.toLowerCase().trim())
    .refine((v) => v.endsWith("@gmail.com") || v.endsWith("@googlemail.com"), {
      message: "Veuillez saisir une adresse Gmail valide (@gmail.com).",
    }),
});

const signupGmailSchema = z.object({
  intent: z.literal("signup"),
  email: z
    .string()
    .email()
    .max(254)
    .transform((v) => v.toLowerCase().trim())
    .refine((v) => v.endsWith("@gmail.com") || v.endsWith("@googlemail.com"), {
      message: "Veuillez saisir une adresse Gmail valide (@gmail.com).",
    }),
  password: z.string().min(8).max(128).optional(),
  name: z.string().trim().min(2).max(70),
  username: z.string().trim().min(2).max(35).optional(),
  gender: z.enum(["male", "female"]),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  countryCode: z.string().length(2).optional().default(LOCKED_COUNTRY_CODE),
  neighborhood: z.string().trim().min(1).max(80),
  profession: z.string().trim().min(2).max(100),
  bio: z.string().trim().max(600).optional(),
  ref: z.string().max(300).optional(),
});

/**
 * Flux dédié « Continuer avec Gmail » :
 * - Si le compte Gmail existe déjà -> envoi d'un code OTP de confirmation sécurisé (empêche toute usurpation).
 * - Si c'est un nouveau compte -> validation stricte 18+, verrouillage genre, pays, quartier,
 *   capture du parrainage (?ref=), puis envoi du code OTP de confirmation.
 */
export async function POST(request: NextRequest) {
  const limit = rateLimit(`gmail:${clientIp(request)}`, { max: 8, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  const raw = await request.json().catch(() => null);
  if (!raw) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  if (raw.intent === "login") {
    const parsed = loginGmailSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Adresse Gmail invalide." },
        { status: 400 },
      );
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        {
          error: "Aucun compte trouvé pour cette adresse Gmail. Créez votre profil en 1 minute.",
          needsSignup: true,
        },
        { status: 404 },
      );
    }

    await db
      .update(otpCodes)
      .set({ consumedAt: new Date() })
      .where(and(eq(otpCodes.userId, existing.id), isNull(otpCodes.consumedAt)));

    const code = generateOtp();
    await db.insert(otpCodes).values({
      userId: existing.id,
      codeHash: sha256(code),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    });

    const delivery = await sendOtpEmail(existing.email, code);
    return NextResponse.json({ ok: true, userId: existing.id, requiresOtp: true, ...otpResponse(delivery, code) });
  }

  const parsed = signupGmailSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Veuillez vérifier vos informations Gmail." },
      { status: 400 },
    );
  }

  const input = parsed.data;
  if (!isAdult(input.birthDate)) {
    return NextResponse.json(
      { error: "Âge minimum obligatoire : vous devez avoir au moins 18 ans." },
      { status: 400 },
    );
  }
  if (input.countryCode !== LOCKED_COUNTRY_CODE) {
    return NextResponse.json(
      { error: "Pays de résidence verrouillé exclusivement sur le Burkina Faso." },
      { status: 400 },
    );
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (existing) {
    return NextResponse.json(
      { error: "Un compte existe déjà avec cette adresse Gmail. Connectez-vous." },
      { status: 409 },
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

  const generatedUsername =
    input.username ||
    input.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9_]/g, "_")
      .slice(0, 30);

  const randomPwd = input.password || randomBytes(24).toString("base64url");

  const [user] = await db
    .insert(users)
    .values({
      email: input.email,
      passwordHash: await hashPassword(randomPwd),
      name: input.name,
      username: generatedUsername,
      gender: input.gender,
      birthDate: input.birthDate,
      countryCode: LOCKED_COUNTRY_CODE,
      neighborhood: input.neighborhood,
      contactInfo: "",
      profession: input.profession,
      bio: input.bio || "",
      ambassadorId,
      isVerified: false,
      profileCompleted: true,
    })
    .returning();

  await db
    .update(otpCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(otpCodes.userId, user.id), isNull(otpCodes.consumedAt)));

  const code = generateOtp();
  await db.insert(otpCodes).values({
    userId: user.id,
    codeHash: sha256(code),
    expiresAt: new Date(Date.now() + 10 * 60_000),
  });

  const delivery = await sendOtpEmail(input.email, code);
  return NextResponse.json({
    ok: true,
    userId: user.id,
    requiresOtp: true,
    ...otpResponse(delivery, code),
  });
}
