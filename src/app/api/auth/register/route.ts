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

const schema = z.object({
  email: z.string().email().max(254).transform((value) => value.toLowerCase().trim()),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(2).max(70),
  username: z.string().trim().min(2).max(35).optional(),
  gender: z.enum(["male", "female"]),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  countryCode: z.string().length(2).optional().default(LOCKED_COUNTRY_CODE),
  neighborhood: z.string().trim().max(80).optional(),
  contactInfo: z.string().trim().max(120).optional(),
  profession: z.string().trim().max(100).optional(),
  bio: z.string().trim().max(600).optional(),
  ref: z.string().max(300).optional(),
});

export async function POST(request: NextRequest) {
  if (!rateLimit(`register:${clientIp(request)}`, { max: 8, windowMs: 60_000 }).ok) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }
  try {
    const input = schema.parse(await request.json());

    // Vérification stricte 18 ans
    if (!isAdult(input.birthDate)) {
      return NextResponse.json(
        { error: "Âge minimum obligatoire : vous devez avoir au moins 18 ans." },
        { status: 400 },
      );
    }

    // Pays exclusivement fixé et verrouillé sur le Burkina Faso (BF)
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
        { error: "Un compte existe déjà avec cette adresse e-mail." },
        { status: 409 },
      );
    }

    // Prise en compte du lien ou code d'inscription / parrainage (optionnel)
    const ambassador = await findAmbassadorByRef(input.ref);
    let ambassadorId: string | null = null;
    if (ambassador) {
      ambassadorId = ambassador.id;
      // Incrémente le compteur de visites/entrées de ce lien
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

    const [user] = await db
      .insert(users)
      .values({
        email: input.email,
        passwordHash: await hashPassword(input.password),
        name: input.name,
        username: generatedUsername,
        gender: input.gender,
        birthDate: input.birthDate,
        countryCode: LOCKED_COUNTRY_CODE,
        neighborhood: input.neighborhood || "Somgandé",
        contactInfo: input.contactInfo || "",
        profession: input.profession || "",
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
    // Si l'envoi échoue ou est retardé : option de secours avec le code affiché à l'écran.
    return NextResponse.json({
      ok: true,
      userId: user.id,
      requiresOtp: true,
      requiresSubscription: false,
      ...otpResponse(delivery, code),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Veuillez vérifier les informations fournies." },
        { status: 400 },
      );
    }
    console.error(error);
    return NextResponse.json(
      { error: "Impossible de créer votre compte pour le moment." },
      { status: 500 },
    );
  }
}
