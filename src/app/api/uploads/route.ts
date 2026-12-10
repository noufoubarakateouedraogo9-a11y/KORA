import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { getCurrentUser } from "@/lib/security";
import { rateLimit } from "@/lib/rate-limit";
import { blockIfRestricted } from "@/lib/moderation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });
  const blocked = blockIfRestricted(user);
  if (blocked) return blocked;
  if (!rateLimit(`upload:${user.id}`, { max: 30, windowMs: 60_000 }).ok) {
    return NextResponse.json({ error: "Trop d'envois. Patientez une minute." }, { status: 429 });
  }
  try {
    const form = await request.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") ?? "image");
    const duration = Number(form.get("duration") ?? 0);
    if (!(file instanceof File)) return NextResponse.json({ error: "Fichier manquant." }, { status: 400 });

    // Les vidéos ne sont plus acceptées : photos et vocaux uniquement.
    if (file.type.startsWith("video/")) {
      return NextResponse.json(
        { error: "Les vidéos ne sont pas autorisées. Publiez uniquement une photo." },
        { status: 400 },
      );
    }
    if (file.size > 12 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Le fichier ne doit pas dépasser 12 Mo." },
        { status: 400 },
      );
    }
    if (kind === "voice" && (!Number.isFinite(duration) || duration > 120 || duration <= 0)) {
      return NextResponse.json({ error: "Un vocal doit durer entre 1 et 120 secondes." }, { status: 400 });
    }
    const allowed = kind === "voice"
      ? ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"]
      : ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) return NextResponse.json({ error: "Format de fichier non pris en charge." }, { status: 400 });

    const buffer = Buffer.from(await file.arrayBuffer());
    // Cloudinary en priorité si configuré ; Netlify Blobs sur la plateforme ;
    // repli disque local pour le développement sans Netlify.
    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
      const timestamp = Math.floor(Date.now() / 1000);
      const folder = `kora/${kind === "voice" ? "voices" : "photos"}`;
      const signature = createHash("sha1")
        .update(`folder=${folder}&timestamp=${timestamp}${process.env.CLOUDINARY_API_SECRET}`)
        .digest("hex");
      const cloud = new FormData();
      cloud.append("file", new Blob([buffer], { type: file.type }));
      cloud.append("api_key", process.env.CLOUDINARY_API_KEY);
      cloud.append("timestamp", String(timestamp));
      cloud.append("folder", folder);
      cloud.append("signature", signature);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/${kind === "voice" ? "video" : "image"}/upload`, { method: "POST", body: cloud });
      const data = await response.json();
      if (!response.ok || !data.secure_url) throw new Error(data.error?.message ?? "Échec Cloudinary");
      return NextResponse.json({ url: data.secure_url });
    }

    const extension =
      kind === "voice"
        ? "webm"
        : file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
        ? "webp"
        : "jpg";
    const filename = `${randomUUID()}.${extension}`;
    if (process.env.NETLIFY === "true") {
      const store = getStore("media");
      await store.set(filename, buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
    } else {
      const directory = path.join(process.cwd(), ".data", "uploads");
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, filename), buffer, { mode: 0o600 });
    }
    return NextResponse.json({ url: `/api/media/${filename}` });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Le média n'a pas pu être envoyé." }, { status: 500 });
  }
}
