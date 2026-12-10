import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/security";
import { getProfileById } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Profil introuvable." }, { status: 404 });
  }

  const viewer = await getCurrentUser();
  const profile = await getProfileById(id, viewer?.id ?? null);
  if (!profile) {
    return NextResponse.json({ error: "Profil introuvable." }, { status: 404 });
  }

  return NextResponse.json({ profile, isSelf: viewer?.id === profile.id });
}
