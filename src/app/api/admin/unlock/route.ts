import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  clearAdminUnlocked,
  isAdminUnlocked,
  setAdminUnlocked,
  verifyAdminCode,
} from "@/lib/admin-auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ unlocked: await isAdminUnlocked() });
}

export async function POST(request: NextRequest) {
  const limit = rateLimit(`admin-unlock:${clientIp(request)}`, { max: 10, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 429 });
  }

  const parsed = z
    .object({ code: z.string().min(1).max(40) })
    .safeParse(await request.json().catch(() => null));

  if (!parsed.success || !verifyAdminCode(parsed.data.code)) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 401 });
  }

  await setAdminUnlocked(request);
  return NextResponse.json({ ok: true, unlocked: true });
}

export async function DELETE(request: NextRequest) {
  await clearAdminUnlocked(request);
  return NextResponse.json({ ok: true, unlocked: false });
}
