import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { messages, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/security";
import { blockIfRestricted } from "@/lib/moderation";
import { getActiveSubscription, getConversationMessages, profileFromUser } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Vérifie que le destinataire est valide (même pays, non banni, différent de soi). */
async function findValidPeer(userId: string, userCountry: string, peerId: string) {
  if (userId === peerId) return null;
  const [peer] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, peerId),
        eq(users.countryCode, userCountry),
        ne(users.moderationStatus, "banned"),
      ),
    )
    .limit(1);
  return peer ?? null;
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const peerId = request.nextUrl.searchParams.get("peerId") ?? "";
  if (!z.string().uuid().safeParse(peerId).success) {
    return NextResponse.json({ error: "Conversation invalide." }, { status: 400 });
  }

  const peer = await findValidPeer(user.id, user.countryCode, peerId);
  if (!peer) {
    return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
  }

  const history = await getConversationMessages(user.id, peerId);
  return NextResponse.json({
    messages: history,
    peer: profileFromUser(peer),
  });
}

const schema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), peerId: z.string().uuid(), content: z.string().trim().min(1).max(2000) }),
  z.object({ type: z.literal("voice"), peerId: z.string().uuid(), mediaUrl: z.string().min(1).max(2000), duration: z.number().int().min(1).max(120) }),
  z.object({ type: z.literal("image"), peerId: z.string().uuid(), mediaUrl: z.string().min(1).max(2000), content: z.string().max(500).optional() }),
]);

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

  const blocked = blockIfRestricted(user);
  if (blocked) return blocked;

  if (!(await getActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Abonnement mensuel requis.", requiresSubscription: true },
      { status: 402 },
    );
  }

  try {
    const input = schema.parse(await request.json());
    const peer = await findValidPeer(user.id, user.countryCode, input.peerId);
    if (!peer) {
      return NextResponse.json({ error: "Destinataire introuvable." }, { status: 404 });
    }

    const values =
      input.type === "text"
        ? { senderId: user.id, receiverId: input.peerId, type: input.type, content: input.content }
        : input.type === "voice"
          ? {
              senderId: user.id,
              receiverId: input.peerId,
              type: input.type,
              content: "Message vocal",
              mediaUrl: input.mediaUrl,
              duration: input.duration,
            }
          : {
              senderId: user.id,
              receiverId: input.peerId,
              type: input.type,
              content: input.content ?? "",
              mediaUrl: input.mediaUrl,
            };

    const [message] = await db.insert(messages).values(values).returning();
    return NextResponse.json({
      message: { ...message, createdAt: (message.createdAt ?? new Date()).toISOString() },
    });
  } catch {
    return NextResponse.json({ error: "Le message n'a pas pu être envoyé." }, { status: 400 });
  }
}
