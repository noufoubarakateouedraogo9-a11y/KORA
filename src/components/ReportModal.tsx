"use client";

import { useState } from "react";
import { Archive, Flag, ShieldAlert, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { Spinner } from "./ui";

const REASONS = [
  { value: "fake", label: "Faux profil", hint: "Identité usurpée ou profil non authentique" },
  { value: "scam", label: "Arnaque", hint: "Demande d'argent, lien frauduleux, escroquerie" },
  { value: "disrespect", label: "Propos irrespectueux", hint: "Insultes, discours haineux, moqueries" },
  { value: "forbidden", label: "Contenu interdit", hint: "Nudité, violence, contenu illégal" },
  { value: "harassment", label: "Harcèlement", hint: "Messages répétés, menaces, intimidation" },
] as const;

type Reason = (typeof REASONS)[number]["value"];

/**
 * Signaler un compte + option « Archiver / Masquer » (ne plus voir la personne).
 * À partir de 3 signalements distincts, le compte est automatiquement restreint par la modération.
 */
export function ReportModal({
  open,
  target,
  onClose,
  onHidden,
}: {
  open: boolean;
  target: { id: string; name: string; username?: string };
  onClose: () => void;
  onHidden?: () => void;
}) {
  const { notify, user, openAuth, openGate } = useApp();
  const [reason, setReason] = useState<Reason | null>(null);
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  if (!open) return null;

  async function submit(alsoHide: boolean) {
    if (!reason || sending) return;
    // Signaler exige un abonnement actif : visite libre, paiement requis.
    if (!user) {
      onClose();
      openAuth("login");
      notify("Connectez-vous pour continuer.", "error");
      return;
    }
    if (!user.hasSubscription) {
      onClose();
      openGate();
      return;
    }
    setSending(true);
    try {
      const response = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportedUserId: target.id,
          reason,
          details: details.trim(),
          alsoHide,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Signalement impossible");

      if (alsoHide && onHidden) onHidden();

      setDone(
        data.moderationStatus === "restricted"
          ? "Signalement transmis. Ce compte a été automatiquement restreint par la modération."
          : data.moderationStatus === "banned"
          ? "Signalement transmis. Ce compte a été définitivement banni."
          : "Signalement transmis à la modération de l'agence. Merci de nous aider à garder Kora sûr.",
      );
      notify("Signalement envoyé à la modération.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Signalement impossible", "error");
    } finally {
      setSending(false);
    }
  }

  function close() {
    setReason(null);
    setDetails("");
    setDone(null);
    onClose();
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="report-modal" role="dialog" aria-modal="true" aria-label="Signaler ce compte">
        <button className="icon-button modal-close" onClick={close} aria-label="Fermer">
          <X size={20} />
        </button>

        {done ? (
          <div className="report-done">
            <ShieldAlert size={34} />
            <h2>Signalement envoyé</h2>
            <p>{done}</p>
            <button className="button button-primary button-full" onClick={close}>
              Fermer
            </button>
          </div>
        ) : (
          <>
            <div className="report-head">
              <span className="report-flag">
                <Flag size={20} />
              </span>
              <div>
                <h2>Signaler ce compte</h2>
                <p>
                  @{target.username || target.name} — choisissez la raison du signalement.
                </p>
              </div>
            </div>

            <div className="report-reasons">
              {REASONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`report-reason ${reason === item.value ? "selected" : ""}`}
                  onClick={() => setReason(item.value)}
                >
                  <span className="report-reason-copy">
                    <strong>{item.label}</strong>
                    <small>{item.hint}</small>
                  </span>
                  <span className="report-radio" aria-hidden="true" />
                </button>
              ))}
            </div>

            <label className="field-label" htmlFor="report-details">
              Détails <small>facultatif</small>
            </label>
            <textarea
              id="report-details"
              className="input"
              rows={3}
              maxLength={600}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Expliquez brièvement le problème (pseudos, messages, dates…)"
            />

            <button
              type="button"
              className="button button-primary button-full"
              disabled={!reason || sending}
              onClick={() => void submit(false)}
            >
              {sending ? <Spinner size={16} /> : <Flag size={16} />}
              Envoyer le signalement
            </button>

            <button
              type="button"
              className="button button-outline button-full report-hide-btn"
              disabled={!reason || sending}
              onClick={() => void submit(true)}
            >
              <Archive size={16} />
              Signaler et archiver / masquer ce profil
            </button>

            <p className="report-note">
              Un compte signalé par au moins 3 personnes différentes est automatiquement restreint :
              il ne peut plus publier ni envoyer de messages, mais il peut encore se connecter et
              contester. En cas de récidive après réactivation, il est définitivement banni.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
