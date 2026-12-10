import { readFile } from "node:fs/promises";
import path from "node:path";
import { getStore } from "@netlify/blobs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-f0-9-]+\.(jpg|png|webp|webm)$/.test(name)) return new Response("Not found", { status: 404 });
  const contentType = name.endsWith("webm") ? "audio/webm" : name.endsWith("png") ? "image/png" : name.endsWith("webp") ? "image/webp" : "image/jpeg";
  const headers = { "Content-Type": contentType, "Cache-Control": "public, max-age=31536000, immutable" };
  // Sur Netlify, les médias sont stockés dans Blobs ; en local, sur le disque.
  if (process.env.NETLIFY === "true") {
    try {
      const data = await getStore("media").get(name, { type: "arrayBuffer" });
      if (data) return new Response(data, { headers });
    } catch {
      return new Response("Not found", { status: 404 });
    }
    return new Response("Not found", { status: 404 });
  }
  try {
    const file = await readFile(path.join(process.cwd(), ".data", "uploads", name));
    return new Response(new Uint8Array(file), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
