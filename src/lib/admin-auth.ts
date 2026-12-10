import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "kora_admin_token";

/**
 * Codes administrateur acceptés.
 * - `014978` : code actuel.
 * - `777785` : code conservé pour ne pas couper l'accès existant.
 * Surcharge possible par `ADMIN_SECRET_CODE` (codes séparés par des virgules).
 */
const DEFAULT_CODES = ["014978", "777785"];

function getAllowedCodes(): string[] {
  const raw = process.env.ADMIN_SECRET_CODE?.trim();
  if (!raw) return DEFAULT_CODES;
  const list = raw.split(",").map((code) => code.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_CODES;
}

function getSigningSecret(): string {
  return process.env.ADMIN_SESSION_SECRET ?? `kora-admin-signing-${getAllowedCodes().join("|")}`;
}

/** Vérification en temps constant de l'un des codes administrateur autorisés. */
export function verifyAdminCode(code: string): boolean {
  const received = String(code ?? "").trim();
  if (!received) return false;
  return getAllowedCodes().some((expected) => {
    if (received.length !== expected.length) return false;
    try {
      return timingSafeEqual(Buffer.from(received, "utf8"), Buffer.from(expected, "utf8"));
    } catch {
      return false;
    }
  });
}

function signToken(): string {
  return createHmac("sha256", getSigningSecret()).update("kora-admin-session").digest("hex");
}

function isHttpsRequest(request?: Request): boolean {
  if (!request) return process.env.NODE_ENV === "production";
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export async function setAdminUnlocked(request?: Request) {
  const jar = await cookies();
  const https = isHttpsRequest(request);
  jar.set(ADMIN_COOKIE, signToken(), {
    httpOnly: true,
    sameSite: https ? "none" : "lax",
    secure: https,
    ...(https ? { partitioned: true } : {}),
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}

export async function clearAdminUnlocked(request?: Request) {
  const jar = await cookies();
  const https = isHttpsRequest(request);
  jar.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    sameSite: https ? "none" : "lax",
    secure: https,
    ...(https ? { partitioned: true } : {}),
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export async function isAdminUnlocked(): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (!token) return false;
  const expected = signToken();
  if (token.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(token, "utf8"), Buffer.from(expected, "utf8"));
  } catch {
    return false;
  }
}
