import "server-only";

export type OtpDelivery = {
  delivered: boolean;
  /** Raison affichée à l'utilisateur si l'envoi a échoué. */
  reason?: string;
};

/**
 * Envoie le code OTP par e-mail.
 *
 * Ne lève **jamais** d'exception : si le service d'envoi (Resend, SMTP,
 * fournisseur Supabase, réseau…) échoue ou est indisponible, la méthode
 * renvoie `delivered: false` afin que l'application bascule automatiquement
 * sur l'option de secours affichée à l'écran.
 */
export async function sendOtpEmail(email: string, code: string): Promise<OtpDelivery> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { delivered: false, reason: "Le service d'e-mail n'est pas encore configuré." };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL ?? "Kora <onboarding@resend.dev>",
        to: [email],
        subject: "Votre code de vérification Kora",
        html: `<div style="font-family:Arial,sans-serif;color:#111"><h2>Bienvenue sur Kora</h2><p>Votre code de vérification est :</p><p style="font-size:32px;font-weight:bold;letter-spacing:8px">${code}</p><p>Ce code expire dans 10 minutes. Ne le partagez avec personne.</p></div>`,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return { delivered: false, reason: "Le service d'e-mail n'a pas répondu à temps." };
    }
    return { delivered: true };
  } catch {
    return { delivered: false, reason: "Le service d'e-mail est momentanément indisponible." };
  }
}

/**
 * Prépare la réponse OTP commune : un code est toujours créé en base,
 * et si l'envoi échoue le code est renvoyé pour l'option de secours.
 */
export function otpResponse(delivery: OtpDelivery, code: string) {
  return delivery.delivered
    ? { otpFallback: false as const }
    : { otpFallback: true as const, fallbackCode: code, fallbackReason: delivery.reason };
}
