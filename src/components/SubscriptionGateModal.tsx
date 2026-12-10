"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  LoaderCircle,
  LockKeyhole,
  Phone,
  Send,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { getPricing } from "@/lib/pricing";
import { useI18n } from "@/lib/i18n";
import { useApp } from "./AppProvider";

/** Numéro Wave / Orange Money épinglé de Kora (non modifiable). */
export const KORA_PAYMENT_PHONE = "65 88 28 44";

type PendingState = "none" | "pending" | "approved";

/**
 * Écran d'abonnement obligatoire.
 *
 * - Visite libre conservée (bouton de fermeture en haut).
 * - Numéro Wave / Orange Money épinglé, non modifiable.
 * - Champ pour coller le message de confirmation reçu après le dépôt.
 * - La demande reste en attente jusqu'à l'approbation de l'administrateur.
 */
export function SubscriptionGateModal() {
  const { t } = useI18n();
  const { user, gateOpen, closeGate, refresh, notify } = useApp();
  const [channel, setChannel] = useState<"wave" | "orange-money">("wave");
  const [paymentMessage, setPaymentMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [state, setState] = useState<PendingState>("none");
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const checkStatus = useCallback(async () => {
    setChecking(true);
    try {
      const response = await fetch("/api/subscriptions/confirm", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { state?: PendingState };
      if (data.state === "approved") {
        setState("approved");
        await refresh();
        closeGate();
        notify("Abonnement validé ! Vous pouvez liker, commenter et publier.");
      } else if (data.state === "pending") {
        setState("pending");
      }
    } catch {
      // On réessaiera au prochain tick.
    } finally {
      setChecking(false);
    }
  }, [refresh, closeGate, notify]);

  // Vérification périodique du statut tant que la fenêtre reste ouverte.
  useEffect(() => {
    if (!gateOpen) return;
    void checkStatus();
    intervalRef.current = setInterval(() => void checkStatus(), 5000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [gateOpen, checkStatus]);

  if (!gateOpen || !user) return null;

  const pricing = getPricing(user.gender, user.countryCode);
  const channelLabel = channel === "wave" ? "Wave" : "Orange Money";

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(KORA_PAYMENT_PHONE.replace(/\s/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
      notify("Numéro copié.");
    } catch {
      notify("Copie impossible : " + KORA_PAYMENT_PHONE, "error");
    }
  }

  async function submitPaymentMessage() {
    if (!paymentMessage.trim()) {
      notify("Collez le message de confirmation reçu après le dépôt.", "error");
      return;
    }
    setSending(true);
    try {
      const response = await fetch("/api/subscriptions/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, paymentMessage: paymentMessage.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setState("pending");
      setPaymentMessage("");
      notify("Demande envoyée. Validation en cours…");
    } catch (error) {
      notify(error instanceof Error ? error.message : t("common.error"), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-backdrop gate-backdrop" role="presentation">
      <section
        className="gate-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t("auth.gateTitle")}
      >
        <button
          className="icon-button modal-close"
          onClick={closeGate}
          aria-label="Revenir à la visite libre"
          title="Revenir à la visite libre"
        >
          <X size={20} />
        </button>

        <div className="gate-header">
          <div className="gate-lock-icon">
            <LockKeyhole size={26} />
          </div>
          <h2>Abonnement mensuel Kora</h2>
          <p className="gate-subtitle">
            La visite des profils et des photos reste libre. Pour liker, commenter, écrire,
            publier une photo ou une story, l&apos;abonnement est obligatoire.
          </p>
        </div>

        <div className="gate-tariff-card">
          <div className="tariff-badge">ABONNEMENT MENSUEL · 30 JOURS</div>
          <div className="tariff-user-info">
            <span>Tarif {user.gender === "female" ? "Femme" : "Homme"} · Burkina Faso</span>
          </div>
          <div className="tariff-price">
            {pricing.formatted}
            <small> / mois</small>
          </div>
          <div className="tariff-compare">
            <span>Femmes : 1 150 FCFA / mois</span>
            <span>·</span>
            <span>Hommes : 2 150 FCFA / mois</span>
          </div>
          <ul className="tariff-benefits">
            <li>
              <Check size={16} /> Likes et commentaires illimités
            </li>
            <li>
              <Check size={16} /> Messages, stories et photos publiées
            </li>
            <li>
              <Check size={16} /> Aucune vidéo · photos uniquement
            </li>
          </ul>
        </div>

        {/* ÉTAT EN ATTENTE DE VALIDATION ADMIN */}
        {state === "pending" ? (
          <div className="gate-pending" role="status">
            <span className="gate-pending-icon">
              <LoaderCircle size={22} className="animate-spin" />
            </span>
            <h3>Demande en attente de validation</h3>
            <p>
              Votre dépôt sur le numéro <strong>{KORA_PAYMENT_PHONE}</strong> est reçu. Un
              administrateur vérifie et active votre compte dans quelques minutes : l&apos;accès
              reste bloqué jusqu&apos;à cette validation.
            </p>
            <div className="gate-pending-actions">
              <button
                type="button"
                className="button button-primary"
                onClick={() => void checkStatus()}
                disabled={checking}
              >
                {checking ? <LoaderCircle size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                Vérifier mon statut
              </button>
              <button type="button" className="button button-outline" onClick={closeGate}>
                Continuer à regarder les photos
              </button>
            </div>
            <small className="gate-pending-note">
              Statut mis à jour automatiquement toutes les 5 secondes.
            </small>
          </div>
        ) : (
          <div className="gate-payment-section">
            <span className="field-label">1. Choisissez votre moyen de paiement</span>
            <div className="gate-methods">
              <button
                type="button"
                className={`payment-method ${channel === "wave" ? "selected" : ""}`}
                onClick={() => setChannel("wave")}
              >
                <span className="wave-logo">wave</span>
                {channel === "wave" && <Check size={16} />}
              </button>
              <button
                type="button"
                className={`payment-method ${channel === "orange-money" ? "selected" : ""}`}
                onClick={() => setChannel("orange-money")}
              >
                <span className="orange-logo">
                  orange
                  <br />
                  <b>money</b>
                </span>
                {channel === "orange-money" && <Check size={16} />}
              </button>
            </div>

            {/* NUMÉRO ÉPINGLÉ — non modifiable */}
            <span className="field-label">2. Déposez {pricing.formatted} sur ce numéro épinglé</span>
            <div className="payment-phone-box pinned">
              <div className="payment-phone-icon">
                <Phone size={18} />
              </div>
              <label htmlFor="kora-payment-phone" className="payment-phone-copy">
                <small>Numéro {channelLabel} · Kora</small>
                <input
                  id="kora-payment-phone"
                  className="payment-phone-input"
                  value={KORA_PAYMENT_PHONE}
                  readOnly
                  tabIndex={-1}
                  aria-readonly="true"
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <button
                type="button"
                className="icon-button"
                onClick={() => void copyNumber()}
                aria-label="Copier le numéro"
                title="Copier le numéro"
              >
                {copied ? <Check size={17} /> : <Copy size={17} />}
              </button>
            </div>

            <span className="field-label">
              3. Collez ici le message de confirmation reçu après le dépôt
            </span>
            <textarea
              className="input payment-message-input"
              rows={3}
              value={paymentMessage}
              onChange={(event) => setPaymentMessage(event.target.value)}
              placeholder="Ex. Orange Money : Vous avez envoyé 2150 F à 65882844…"
              maxLength={600}
            />
            <p className="payment-message-hint">
              Après envoi, votre accès reste bloqué jusqu&apos;à validation par l&apos;administrateur.
            </p>

            <button
              type="button"
              className="button button-primary button-full gate-submit"
              onClick={() => void submitPaymentMessage()}
              disabled={sending || paymentMessage.trim().length < 5}
            >
              {sending ? (
                <LoaderCircle size={17} className="animate-spin" />
              ) : (
                <>
                  <Send size={16} />
                  Envoyer pour validation
                </>
              )}
            </button>

            <div className="gate-security-note">
              <ShieldCheck size={14} />
              <span>Validation manuelle par l&apos;agence Kora avant activation</span>
            </div>

            <button type="button" className="text-button gate-browse-link" onClick={closeGate}>
              Continuer à consulter les photos librement
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
