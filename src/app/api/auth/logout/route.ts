import { NextRequest, NextResponse } from "next/server";
import { destroySession } from "@/lib/security";

export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  await destroySession();
  const response = NextResponse.json({ ok: true });
  response.cookies.set("kora_signed_out", "1", { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax" });
  return response;
}
