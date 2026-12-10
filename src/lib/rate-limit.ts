import "server-only";

type Bucket = { count: number; resetAt: number };
const store = new Map<string, Bucket>();

export function rateLimit(
  key: string,
  options: { max: number; windowMs: number },
): { ok: boolean; remaining: number } {
  const now = Date.now();
  const bucket = store.get(key);

  if (!bucket || bucket.resetAt < now) {
    store.set(key, { count: 1, resetAt: now + options.windowMs });
    return { ok: true, remaining: options.max - 1 };
  }

  bucket.count += 1;
  return { ok: bucket.count <= options.max, remaining: Math.max(0, options.max - bucket.count) };
}

export function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  );
}

if (typeof setInterval === "function") {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of store) {
      if (bucket.resetAt < now) store.delete(key);
    }
    if (store.size > 20000) store.clear();
  }, 60_000);
  if (typeof timer.unref === "function") timer.unref();
}
