import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
const cache = new Map<string, string>();
const aliases: Record<string, string> = { zh: "zh-CN", pt: "pt", nb: "no", nn: "no" };

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.slice(0, 800) : "";
  const target = typeof body?.target === "string" ? body.target.slice(0, 8) : "";
  if (!text || !target) return NextResponse.json({ text });
  const key = `${target}:${text}`;
  if (cache.has(key)) return NextResponse.json({ text: cache.get(key) });
  try {
    const params = new URLSearchParams({ q: text, langpair: `fr|${aliases[target] ?? target}` });
    const response = await fetch(`https://api.mymemory.translated.net/get?${params}`, { signal: AbortSignal.timeout(6000) });
    const data = await response.json();
    const translated = data?.responseData?.translatedText;
    if (typeof translated === "string" && translated && translated !== "MYMEMORY WARNING") {
      cache.set(key, translated);
      return NextResponse.json({ text: translated });
    }
  } catch {
    // Repli propre : l'interface reste utilisable même sans service de traduction.
  }
  return NextResponse.json({ text });
}
