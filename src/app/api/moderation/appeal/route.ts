import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Contestation d'une restriction : le membre restreint écrit sa justification.
 * L'administrateur peut ensuite réactiver le compte si la justification est recevable.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const limit = rateLimit(`appeal:${clientIp(request)}`, { max: 5, windowMs: 300_000 });
  if (!limit.ok) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez plus tard." }, { status: 429 });
  }

  const parsed = z
    .object({ message: z.string().trim().min(15, "Développez votre justification (15 caractères minimum).").max(1500) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Justification invalide." },
      { status: 400 },
    );
  }

  if (user.moderationStatus === "banned") {
    return NextResponse.json(
      { error: "Ce compte est définitivement banni : aucune contestation n'est possible." },
      { status: 403 },
    );
  }

  await db
    .update(users)
    .set({ appealMessage: parsed.data.message, appealStatus: "pending" })
    .where(eq(users.id, user.id));

  return NextResponse.json({
    ok: true,
    appealStatus: "pending",
    message: "Votre contestation a été transmise à la modération de l'agence.",
  });
}
