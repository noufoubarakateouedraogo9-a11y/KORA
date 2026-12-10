import "server-only";
import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { reports, users } from "@/db/schema";

/** Nombre de signalements distincts nécessaires pour restreindre automatiquement un compte. */
const AUTO_RESTRICT_THRESHOLD = 3;

export function isRestricted(user: { moderationStatus?: string } | null | undefined) {
  return user?.moderationStatus === "restricted" || user?.moderationStatus === "banned";
}

/** Garde-fou : un compte restreint ne peut plus publier ni envoyer de messages (mais peut se connecter). */
export function blockIfRestricted(user: { moderationStatus?: string } | null | undefined) {
  if (user?.moderationStatus === "banned") {
    return NextResponse.json(
      {
        error: "Votre compte est définitivement banni de Kora.",
        code: "banned",
      },
      { status: 403 },
    );
  }
  if (user?.moderationStatus === "restricted") {
    return NextResponse.json(
      {
        error:
          "Votre compte est restreint : publication et messages sont désactivés. Vous pouvez contester depuis Paramètres.",
        code: "restricted",
      },
      { status: 403 },
    );
  }
  return null;
}

/**
 * Évalue les signalements d'un compte :
 * - à partir de 3 signalements distincts → restriction automatique (notification + possibilité de contester) ;
 * - si le compte recommence après réactivation → bannissement définitif.
 */
export async function evaluateReportsForUser(reportedUserId: string) {
  const [totals] = await db
    .select({
      total: sql<number>`count(*)::int`,
      distinct: sql<number>`count(distinct ${reports.reporterId})::int`,
    })
    .from(reports)
    .where(eq(reports.reportedUserId, reportedUserId));

  const total = totals?.total ?? 0;

  const [target] = await db.select().from(users).where(eq(users.id, reportedUserId)).limit(1);
  if (!target) return { status: "active" as const };

  if (target.moderationStatus === "banned") return { status: "banned" as const };

  const newReports = total - (target.reportsBaseline ?? 0);
  if (newReports < AUTO_RESTRICT_THRESHOLD) return { status: target.moderationStatus };

  // Déjà restreint puis réactivé, et re-signalé massivement → bannissement définitif.
  if ((target.restrictionCount ?? 0) >= 1) {
    await db
      .update(users)
      .set({
        moderationStatus: "banned",
        restrictionReason: "Bannissement définitif : compte signalé à nouveau après réactivation.",
        appealStatus: "none",
        appealMessage: "",
        reportsBaseline: total,
      })
      .where(eq(users.id, reportedUserId));
    return { status: "banned" as const };
  }

  await db
    .update(users)
    .set({
      moderationStatus: "restricted",
      restrictionCount: (target.restrictionCount ?? 0) + 1,
      restrictionReason: `Compte automatiquement restreint après ${newReports} signalements (faux profil, arnaque, propos irrespectueux, contenu interdit ou harcèlement).`,
      appealStatus: "none",
      appealMessage: "",
      reportsBaseline: total,
    })
    .where(eq(users.id, reportedUserId));

  return { status: "restricted" as const };
}

/** Statistiques de signalements pour le tableau de bord administrateur. */
export async function getModerationOverview() {
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      username: users.username,
      avatarUrl: users.avatarUrl,
      moderationStatus: users.moderationStatus,
      restrictionCount: users.restrictionCount,
      restrictionReason: users.restrictionReason,
      appealMessage: users.appealMessage,
      appealStatus: users.appealStatus,
      reportCount: sql<number>`(
        select count(*)::int from ${reports}
        where ${reports.reportedUserId} = ${users.id}
      )`,
      lastReportAt: sql<string | null>`(
        select max(${reports.createdAt}) from ${reports}
        where ${reports.reportedUserId} = ${users.id}
      )`,
    })
    .from(users)
    .where(sql`${users.moderationStatus} <> 'active' or exists (
      select 1 from ${reports} where ${reports.reportedUserId} = ${users.id}
    )`)
    .orderBy(sql`${users.moderationStatus} asc, ${users.name} asc`)
    .limit(100);

  return rows.map((row) => ({
    ...row,
    username: row.username || row.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
    avatarUrl: row.avatarUrl ?? null,
    restrictionCount: row.restrictionCount ?? 0,
    restrictionReason: row.restrictionReason ?? "",
    appealMessage: row.appealMessage ?? "",
    appealStatus: row.appealStatus ?? "none",
    lastReportAt: row.lastReportAt ?? null,
  }));
}

export async function hasReported(reporterId: string, reportedUserId: string) {
  const [row] = await db
    .select({ id: reports.id })
    .from(reports)
    .where(and(eq(reports.reporterId, reporterId), eq(reports.reportedUserId, reportedUserId)))
    .limit(1);
  return Boolean(row);
}
