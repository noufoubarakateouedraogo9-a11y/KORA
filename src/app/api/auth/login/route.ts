import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { otpCodes, users } from "@/db/schema";
import { createSession, generateOtp, sha256, verifyPassword } from "@/lib/security";
import { sendOtpEmail, otpResponse } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  if (!rateLimit(`login:${clientIp(request)}`, { max: 10, windowMs: 60_000 }).ok) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }
  try {
    const input = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(await request.json());
    const [user] = await db.select().from(users).where(eq(users.email, input.email.toLowerCase().trim())).limit(1);
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      return NextResponse.json({ error: "E-mail ou mot de passe incorrect." }, { status: 401 });
    }
    if (!user.isVerified) {
      await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.userId, user.id), isNull(otpCodes.consumedAt)));
      const code = generateOtp();
      await db.insert(otpCodes).values({ userId: user.id, codeHash: sha256(code), expiresAt: new Date(Date.now() + 600_000) });
      const [latest] = await db.select().from(otpCodes).where(eq(otpCodes.userId, user.id)).orderBy(desc(otpCodes.createdAt)).limit(1);
      const delivery = await sendOtpEmail(user.email, code);
      return NextResponse.json({ requiresOtp: true, userId: user.id, otpId: latest?.id, ...otpResponse(delivery, code) });
    }
    await createSession(user.id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Connexion impossible. Vérifiez vos identifiants." }, { status: 400 });
  }
}
