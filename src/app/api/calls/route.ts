import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { calls, matches, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { getActiveSubscription } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  const callId = request.nextUrl.searchParams.get("callId");
  if (callId) {
    const [call] = await db.select().from(calls).where(and(eq(calls.id, callId), or(eq(calls.callerId, user.id), eq(calls.calleeId, user.id)))).limit(1);
    return NextResponse.json({ call });
  }
  const [call] = await db.select().from(calls).where(and(eq(calls.calleeId, user.id), eq(calls.status, "ringing"))).orderBy(desc(calls.createdAt)).limit(1);
  return NextResponse.json({ call: call ?? null });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  if (!(await getActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Abonnement mensuel requis.", requiresSubscription: true },
      { status: 402 },
    );
  }
  try {
    const input = z.object({ calleeId: z.string().uuid(), offer: z.string().min(20).max(100_000) }).parse(await request.json());
    const [callee] = await db.select().from(users).where(eq(users.id, input.calleeId)).limit(1);
    if (!callee || callee.countryCode !== user.countryCode) return NextResponse.json({ error: "Appel non autorisé." }, { status: 403 });
    const [match] = await db.select().from(matches).where(or(
      and(eq(matches.userOneId, user.id), eq(matches.userTwoId, callee.id)),
      and(eq(matches.userOneId, callee.id), eq(matches.userTwoId, user.id)),
    )).limit(1);
    if (!match) return NextResponse.json({ error: "Vous devez d'abord matcher." }, { status: 403 });
    const [call] = await db.insert(calls).values({ callerId: user.id, calleeId: input.calleeId, offer: input.offer, status: "ringing" }).returning();
    return NextResponse.json({ call });
  } catch {
    return NextResponse.json({ error: "Impossible de démarrer l'appel." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  try {
    const input = z.object({ callId: z.string().uuid(), answer: z.string().max(100_000).optional(), status: z.enum(["active", "declined", "ended"]) }).parse(await request.json());
    const [call] = await db.select().from(calls).where(eq(calls.id, input.callId)).limit(1);
    if (!call || (call.callerId !== user.id && call.calleeId !== user.id)) return NextResponse.json({ error: "Appel introuvable." }, { status: 404 });
    if (input.answer && call.calleeId !== user.id) return NextResponse.json({ error: "Action non autorisée." }, { status: 403 });
    await db.update(calls).set({ answer: input.answer, status: input.status, endedAt: input.status === "ended" || input.status === "declined" ? new Date() : null }).where(eq(calls.id, call.id));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "L'appel n'a pas pu être mis à jour." }, { status: 400 });
  }
}
