import "server-only";
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import type { CurrentUser } from "./types";
import { calculateAge } from "./pricing";

const scrypt = promisify(scryptCallback);
export const SESSION_COOKIE = "kora_session";
const SESSION_DAYS = 30;

/**
 * Attributs de cookie qui fonctionnent aussi dans l'aperçu intégré (iframe d'un autre site) :
 * SameSite=None + Secure + Partitioned (CHIPS). La protection CSRF est assurée par src/proxy.ts.
 */
export const EMBED_SAFE_COOKIE = { sameSite: "none", secure: true, partitioned: true } as const;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(key, "hex");
  return hash.length === expected.length && timingSafeEqual(hash, expected);
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function generateOtp() {
  return String(randomInt(100000, 1000000));
}

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min) + min);
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    ...EMBED_SAFE_COOKIE,
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    ...EMBED_SAFE_COOKIE,
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  return serializeUser(row.user);
}

export function serializeUser(user: typeof users.$inferSelect): CurrentUser {
  const age = calculateAge(user.birthDate);
  const isBoosted = user.boostedUntil ? new Date(user.boostedUntil) > new Date() : false;

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    username: user.username || user.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
    age,
    gender: user.gender,
    birthDate: user.birthDate,
    countryCode: user.countryCode,
    city: user.city,
    neighborhood: user.neighborhood || "Somgandé",
    contactInfo: user.contactInfo || "",
    profession: user.profession,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    photos: user.avatarUrl ? [user.avatarUrl] : [],
    themePreference: (user.themePreference as "dark" | "light") || "dark",
    storyNote: user.storyNote || "Par curiosité...",
    profileViews: user.profileViews ?? 142,
    isBoosted,
    boostedUntil: user.boostedUntil?.toISOString() ?? null,
    isVerified: user.isVerified,
    isOnline: user.isOnline,
    role: user.role,
    profileCompleted: user.profileCompleted,
    hasSubscription: false,
    moderationStatus:
      user.moderationStatus === "restricted" || user.moderationStatus === "banned"
        ? user.moderationStatus
        : "active",
    restrictionReason: user.restrictionReason ?? "",
    appealStatus:
      user.appealStatus === "pending" ||
      user.appealStatus === "approved" ||
      user.appealStatus === "rejected"
        ? user.appealStatus
        : "none",
  };
}
