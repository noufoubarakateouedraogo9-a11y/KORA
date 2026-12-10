import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/security";
import { hydrateCurrentUser } from "@/lib/data";

export const dynamic = "force-dynamic";
export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ user: user ? await hydrateCurrentUser(user) : null });
}
