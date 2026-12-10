import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { supportTickets } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const createTicketSchema = z.object({
  email: z.string().email("Adresse e-mail invalide.").max(254).transform((v) => v.toLowerCase().trim()),
  category: z.enum(["payment", "login", "bug", "report", "other"]),
  subject: z.string().trim().min(3, "Sujet trop court.").max(140),
  message: z.string().trim().min(10, "Décrivez votre demande (10 caractères minimum).").max(2000),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ tickets: [] });
  }

  const rows = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.userId, user.id))
    .orderBy(desc(supportTickets.createdAt))
    .limit(15);

  return NextResponse.json({
    tickets: rows.map((t) => ({
      id: t.id,
      email: t.email,
      category: t.category,
      subject: t.subject,
      message: t.message,
      status: t.status,
      createdAt: (t.createdAt ?? new Date()).toISOString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const limit = rateLimit(`support:${clientIp(request)}`, { max: 6, windowMs: 60_000 });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Trop de demandes envoyées. Réessayez dans une minute." },
      { status: 429 },
    );
  }

  const user = await getCurrentUser();
  const raw = await request.json().catch(() => null);
  const parsed = createTicketSchema.safeParse(raw);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Veuillez vérifier le formulaire." },
      { status: 400 },
    );
  }

  const [created] = await db
    .insert(supportTickets)
    .values({
      userId: user?.id ?? null,
      email: parsed.data.email,
      category: parsed.data.category,
      subject: parsed.data.subject,
      message: parsed.data.message,
      status: "open",
    })
    .returning();

  return NextResponse.json(
    {
      ok: true,
      ticket: {
        id: created.id,
        reference: `KORA-${created.id.slice(0, 6).toUpperCase()}`,
        status: created.status,
        createdAt: (created.createdAt ?? new Date()).toISOString(),
      },
    },
    { status: 201 },
  );
}
