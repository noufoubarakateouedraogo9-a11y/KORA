import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ambassadors } from "@/db/schema";
import { getAmbassadorStats, slugify } from "@/lib/ambassadors";
import { isAdminUnlocked } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  return NextResponse.json({ ambassadors: await getAmbassadorStats(origin) });
}

const schema = z.object({
  name: z.string().trim().min(2).max(100).regex(/^[\p{L}\p{N} _.'-]{2,100}$/u, "Nom invalide."),
  email: z.string().email().max(254).optional().or(z.literal("")),
  phone: z.string().max(30).optional().or(z.literal("")),
});

export async function POST(request: NextRequest) {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }
  try {
    const input = schema.parse(await request.json());
    const base = slugify(input.name);
    const [existing] = await db
      .select({ id: ambassadors.id })
      .from(ambassadors)
      .where(eq(ambassadors.slug, base))
      .limit(1);
    const slug = existing ? `${base}-${randomBytes(2).toString("hex")}` : base;
    const [ambassador] = await db
      .insert(ambassadors)
      .values({ name: input.name, slug, email: input.email || null, phone: input.phone || null })
      .returning();
    return NextResponse.json({ ambassador }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Impossible de créer cet ambassadeur." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }
  const input = z
    .object({ id: z.string().uuid(), isActive: z.boolean() })
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  // Le lien d'invitation principal reste toujours actif.
  await db
    .update(ambassadors)
    .set({ isActive: input.data.isActive })
    .where(and(eq(ambassadors.id, input.data.id), eq(ambassadors.isPrimary, false)));
  return NextResponse.json({ ok: true });
}
