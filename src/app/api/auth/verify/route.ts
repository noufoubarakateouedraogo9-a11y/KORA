import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { otpCodes, users } from "@/db/schema";
import { createSession, sha256 } from "@/lib/security";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
const schema = z.object({ userId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) });

export async function POST(request: NextRequest) {
  if (!rateLimit(`verify:${clientIp(request)}`, { max: 12, windowMs: 60_000 }).ok) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }
  try {
    const input = schema.parse(await request.json());
    const [otp] = await db.select().from(otpCodes).where(and(
      eq(otpCodes.userId, input.userId),
      isNull(otpCodes.consumedAt),
    )).orderBy(desc(otpCodes.createdAt)).limit(1);
    if (!otp || otp.expiresAt < new Date()) {
      return NextResponse.json({ error: "Ce code a expiré. Demandez-en un nouveau." }, { status: 400 });
    }
    if (otp.attempts >= 5) {
      return NextResponse.json({ error: "Trop de tentatives. Demandez un nouveau code." }, { status: 429 });
    }
    if (otp.codeHash !== sha256(input.code)) {
      await db.update(otpCodes).set({ attempts: otp.attempts + 1 }).where(eq(otpCodes.id, otp.id));
      return NextResponse.json({ error: "Le code est incorrect." }, { status: 400 });
    }
    await db.update(otpCodes).set({ consumedAt: new Date() }).where(eq(otpCodes.id, otp.id));
    await db.update(users).set({ isVerified: true, lastActiveAt: new Date() }).where(eq(users.id, input.userId));
    await createSession(input.userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Code de vérification invalide." }, { status: 400 });
    console.error(error);
    return NextResponse.json({ error: "Vérification impossible pour le moment." }, { status: 500 });
  }
}
