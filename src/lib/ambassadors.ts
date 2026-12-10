import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { ambassadors, subscriptions, users } from "@/db/schema";
import type { AmbassadorStats } from "./types";
import { normalizeReferralSlug, slugify } from "./referral";

export { slugify };

/** Statistiques des liens ambassadeurs (le lien d'invitation principal est affiché à part). */
export async function getAmbassadorStats(origin: string): Promise<AmbassadorStats[]> {
  const rows = await db
    .select()
    .from(ambassadors)
    .where(eq(ambassadors.isPrimary, false))
    .orderBy(ambassadors.createdAt);

  return Promise.all(
    rows.map(async (ambassador) => {
      const [signups] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.ambassadorId, ambassador.id));

      const [payments] = await db
        .select({
          count: sql<number>`count(distinct ${subscriptions.userId})::int`,
        })
        .from(subscriptions)
        .innerJoin(users, eq(subscriptions.userId, users.id))
        .where(
          and(
            eq(users.ambassadorId, ambassador.id),
            eq(subscriptions.status, "active"),
          ),
        );

      return {
        id: ambassador.id,
        name: ambassador.name,
        slug: ambassador.slug,
        email: ambassador.email,
        phone: ambassador.phone,
        isActive: ambassador.isActive,
        referralUrl: `${origin}/?ref=${ambassador.slug}&signup=1`,
        visits: ambassador.visits ?? 0,
        signups: signups?.count ?? 0,
        payingSubscribers: payments?.count ?? 0,
        createdAt: (ambassador.createdAt ?? new Date()).toISOString(),
      };
    }),
  );
}

/**
 * Recherche d'un ambassadeur actif à partir du lien, code ou nom saisi à l'inscription.
 * Supporte :
 * - Lien complet ("https://.../?ref=salimata-ouedraogo&signup=1")
 * - Paramètre URL ("?ref=salimata-ouedraogo" ou "ref=salimata-ouedraogo")
 * - Slug direct ("salimata-ouedraogo")
 * - Nom complet de la personne ("Salimata Ouédraogo")
 * Si aucun ambassadeur n'est trouvé ou si le champ est vide, renvoie null (champ optionnel).
 */
export async function findAmbassadorByRef(raw: string | null | undefined) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const slug = normalizeReferralSlug(trimmed);
  const slugifiedName = slugify(trimmed);

  const orConditions = [];
  if (slug) orConditions.push(eq(ambassadors.slug, slug));
  if (slugifiedName && slugifiedName !== slug) orConditions.push(eq(ambassadors.slug, slugifiedName));
  orConditions.push(ilike(ambassadors.name, trimmed));

  const [ambassador] = await db
    .select()
    .from(ambassadors)
    .where(and(eq(ambassadors.isActive, true), or(...orConditions)))
    .limit(1);

  return ambassador ?? null;
}

/**
 * Lien d'invitation principal de KORA (unique, créé automatiquement au premier affichage).
 * Il réutilise la capture ?ref= déjà en place à l'inscription (e-mail et Gmail).
 */
export async function getOrCreatePrimaryInvite() {
  const findPrimary = async () => {
    const [row] = await db
      .select()
      .from(ambassadors)
      .where(eq(ambassadors.isPrimary, true))
      .limit(1);
    return row ?? null;
  };

  const existing = await findPrimary();
  if (existing) return existing;

  for (const slug of ["kora", "invitation-kora", `kora-${randomBytes(3).toString("hex")}`]) {
    const [created] = await db
      .insert(ambassadors)
      .values({ name: "Lien d'invitation Kora", slug, isPrimary: true, isActive: true })
      .onConflictDoNothing()
      .returning();
    if (created) return created;

    // Création simultanée depuis un autre onglet : on récupère le lien déjà créé.
    const raced = await findPrimary();
    if (raced) return raced;
  }

  throw new Error("Impossible de créer le lien d'invitation.");
}

export type InviteSnapshot = {
  slug: string;
  visits: number;
  accountsCreated: number;
  pendingAccounts: number;
  lastAccountAt: string | null;
  checkedAt: string;
};

/** Compteurs en temps réel du lien d'invitation principal. */
export async function getInviteSnapshot(): Promise<InviteSnapshot> {
  const invite = await getOrCreatePrimaryInvite();

  const [row] = await db
    .select({
      created: sql<number>`count(*) filter (where ${users.isVerified})::int`,
      pending: sql<number>`count(*) filter (where not ${users.isVerified})::int`,
      last: sql<Date | string | null>`max(${users.createdAt}) filter (where ${users.isVerified})`,
    })
    .from(users)
    .where(eq(users.ambassadorId, invite.id));

  return {
    slug: invite.slug,
    visits: invite.visits ?? 0,
    accountsCreated: row?.created ?? 0,
    pendingAccounts: row?.pending ?? 0,
    lastAccountAt: row?.last ? new Date(row.last).toISOString() : null,
    checkedAt: new Date().toISOString(),
  };
}
