import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { otpCodes, users } from "@/db/schema";
import { generateOtp, sha256 } from "@/lib/security";
import { sendOtpEmail, otpResponse } from "@/lib/email";

export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  const parsed = z.object({ userId: z.string().uuid() }).safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const [user] = await db.select().from(users).where(eq(users.id, parsed.data.userId)).limit(1);
  if (!user) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
  await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.userId, user.id), isNull(otpCodes.consumedAt)));
  const code = generateOtp();
  await db.insert(otpCodes).values({ userId: user.id, codeHash: sha256(code), expiresAt: new Date(Date.now() + 600_000) });
  const delivery = await sendOtpEmail(user.email, code);
  return NextResponse.json({ ok: true, userId: user.id, requiresOtp: true, ...otpResponse(delivery, code) });
}
