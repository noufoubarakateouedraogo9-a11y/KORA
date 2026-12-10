import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-f0-9-]+\.(jpg|png|webp|webm)$/.test(name)) return new Response("Not found", { status: 404 });
  try {
    const file = await readFile(path.join(process.cwd(), ".data", "uploads", name));
    const contentType = name.endsWith("webm") ? "audio/webm" : name.endsWith("png") ? "image/png" : name.endsWith("webp") ? "image/webp" : "image/jpeg";
    return new Response(new Uint8Array(file), { headers: { "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
