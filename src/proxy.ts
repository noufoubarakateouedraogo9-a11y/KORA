import { NextResponse, type NextRequest } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Protection CSRF.
 * Les cookies de session sont en SameSite=None pour fonctionner dans l'aperçu intégré :
 * toute requête qui modifie des données doit donc provenir de KORA elle-même.
 * Les webhooks de paiement (appels serveur à serveur) ne sont pas concernés.
 */
export function proxy(request: NextRequest) {
  if (
    MUTATING_METHODS.has(request.method) &&
    !request.nextUrl.pathname.startsWith("/api/webhooks/")
  ) {
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      return NextResponse.json({ error: "Requête refusée." }, { status: 403 });
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
