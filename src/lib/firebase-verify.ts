import "server-only";

export type FirebaseIdentity = {
  email: string;
  displayName: string;
  photoUrl: string | null;
  localId: string;
  emailVerified: boolean;
};

const API_KEY =
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "AIzaSyDudkxotYPJ4b2LgN8jddjKFhlx0vX8Sng";

/**
 * Vérifie côté serveur un jeton d'identité Firebase émis par le SDK client.
 * Utilise l'API officielle `accounts:lookup` du projet, authentifiée par la clé
 * publique du projet : le serveur reçoit ainsi un identité prouvée par Firebase.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<FirebaseIdentity | null> {
  if (!idToken || idToken.length < 40 || idToken.length > 4096) return null;

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!response.ok) return null;

    const data = (await response.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        photoUrl?: string;
        emailVerified?: boolean;
      }>;
    };

    const account = data.users?.[0];
    // Un compte créé par e-mail/mot de passe n'est pas encore marqué "email vérifié"
    // côté Firebase : la présence du compte prouve que le jeton a bien été délivré
    // après authentification (Google popup ou mot de passe).
    if (!account?.email) return null;

    return {
      email: account.email.toLowerCase().trim(),
      displayName: account.displayName ?? "",
      photoUrl: account.photoUrl ?? null,
      localId: account.localId ?? "",
      emailVerified: Boolean(account.emailVerified),
    };
  } catch {
    return null;
  }
}
