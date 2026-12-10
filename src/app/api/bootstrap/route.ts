import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security";
import { getConversations, getFeedProfiles, hydrateCurrentUser } from "@/lib/data";
import { LOCKED_COUNTRY_CODE } from "@/lib/countries";

export const dynamic = "force-dynamic";

/**
 * MODE PRATIQUE :
 * - Aucun profil fictif.
 * - Pays exclusivement fixé et verrouillé sur le Burkina Faso (BF).
 * - Un visiteur non connecté peut parcourir librement les profils et photos publics au Burkina Faso.
 */
export async function GET() {
  try {
    const user = await getCurrentUser();

    if (!user) {
      const feed = await getFeedProfiles({
        currentUserId: null,
        countryCode: LOCKED_COUNTRY_CODE,
        gender: "all",
        limit: 8,
      });

      return NextResponse.json({
        user: null,
        conversations: [],
        feed,
      });
    }

    const hydrated = await hydrateCurrentUser(user);
    const [conversations, feed] = await Promise.all([
      getConversations(user.id),
      getFeedProfiles({
        currentUserId: user.id,
        countryCode: user.countryCode,
        gender: "all",
        limit: 8,
      }),
    ]);

    return NextResponse.json({ user: hydrated, conversations, feed });
  } catch (error) {
    console.error("Bootstrap failed", error);
    return NextResponse.json({ error: "Impossible de charger Kora." }, { status: 500 });
  }
}
