import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ambassadors } from "@/db/schema";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { EMBED_SAFE_COOKIE } from "@/lib/security";

export const dynamic = "force-dynamic";

const schema = z.object({ ref: z.string().trim().min(1).max(120) });

export async function POST(request: NextRequest) {
  const limit = rateLimit(`ref-track:${clientIp(request)}`, { max: 20, windowMs: 60_000 });
  if (!limit.ok) return NextResponse.json({ ok: false }, { status: 429 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });

  const slug = parsed.data.ref.toLowerCase();
  const cookieKey = `kora_ref_${slug.replace(/[^a-z0-9_-]/g, "")}`;
  if (request.cookies.get(cookieKey)?.value === "1") {
    return NextResponse.json({ ok: true, counted: false });
  }

  const [updated] = await db
    .update(ambassadors)
    .set({ visits: sql`${ambassadors.visits} + 1` })
    .where(and(eq(ambassadors.slug, slug), eq(ambassadors.isActive, true)))
    .returning({ id: ambassadors.id });

  const response = NextResponse.json({ ok: true, counted: Boolean(updated) });
  if (updated) {
    response.cookies.set(cookieKey, "1", {
      httpOnly: true,
      ...EMBED_SAFE_COOKIE,
      path: "/",
      maxAge: 60 * 60 * 24,
    });
  }
  return response;
}
