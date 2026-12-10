/**
 * Transformation d'une chaîne en slug URL propre.
 */
export function slugify(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "ambassadeur"
  );
}

/**
 * Normalisation du lien / code d'invitation ou parrainage saisi à l'inscription.
 *
 * Accepte et reconnaît automatiquement :
 * - Lien complet : "https://kora.bf/?ref=salimata-ouedraogo&signup=1"
 * - Paramètre URL : "?ref=salimata-ouedraogo" ou "ref=salimata-ouedraogo"
 * - Code/Slug direct : "salimata-ouedraogo"
 * - Nom de l'ambassadeur : "Salimata Ouédraogo" ou "Ali Traore"
 *
 * Retourne toujours un slug propre et minuscule, ou "" si vide (champ optionnel).
 */
export function normalizeReferralSlug(value: string | null | undefined): string {
  if (!value) return "";
  const raw = value.trim();
  if (!raw) return "";

  let slug = "";

  try {
    if (/^https?:\/\//i.test(raw) || raw.startsWith("//")) {
      const url = new URL(raw.startsWith("//") ? `https:${raw}` : raw);
      slug = url.searchParams.get("ref") ?? "";
      if (!slug) {
        const segments = url.pathname.split("/").filter(Boolean);
        const candidate = segments[segments.length - 1] ?? "";
        slug = candidate.startsWith("ref=") ? candidate.slice(4) : candidate;
      }
    } else if (raw.startsWith("?")) {
      slug = new URLSearchParams(raw).get("ref") ?? "";
    } else if (raw.includes("ref=")) {
      slug = new URLSearchParams(raw.startsWith("?") ? raw : `?${raw}`).get("ref") ?? "";
    } else {
      slug = raw;
    }
  } catch {
    slug = raw;
  }

  // Si le code ou le texte contient des espaces ou des accents (ex. nom d'une personne)
  if (slug.includes(" ") || /[^\x00-\x7F]/.test(slug)) {
    return slugify(slug);
  }

  return slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 120);
}
