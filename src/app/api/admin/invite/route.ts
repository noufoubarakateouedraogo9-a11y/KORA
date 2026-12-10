import { NextResponse } from "next/server";
import { getInviteSnapshot } from "@/lib/ambassadors";
import { isAdminUnlocked } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

/** Lien d'invitation principal + nombre de comptes créés avec ce lien. */
export async function GET() {
  if (!(await isAdminUnlocked())) {
    return NextResponse.json({ error: "Accès impossible" }, { status: 403 });
  }
  try {
    return NextResponse.json({ invite: await getInviteSnapshot() });
  } catch (error) {
    console.error("Invite snapshot failed", error);
    return NextResponse.json({ error: "Lien d'invitation indisponible." }, { status: 500 });
  }
}
