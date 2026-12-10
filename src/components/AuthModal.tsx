"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Link2,
  LockKeyhole,
  Mail,
  MapPin,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { LOCKED_COUNTRY_CODE, countryName } from "@/lib/countries";
import { normalizeReferralSlug } from "@/lib/referral";
import { useI18n } from "@/lib/i18n";
import { useApp } from "./AppProvider";
import { Logo, Spinner } from "./ui";

/** Applique la réponse OTP : mémorise l'éventuel code de secours renvoyé par le serveur. */
function readOtpResponse(data: Record<string, unknown>): { userId: string; fallbackCode: string; fallbackReason: string } {
  return {
    userId: typeof data.userId === "string" ? data.userId : "",
    fallbackCode: typeof data.fallbackCode === "string" ? data.fallbackCode : "",
    fallbackReason: typeof data.fallbackReason === "string" ? data.fallbackReason : "",
  };
}

export function AuthModal() {
  const { authOpen, authMode, closeAuth, refresh, notify, openGate } = useApp();
  const { t, locale } = useI18n();

  const [mode, setMode] = useState<"login" | "signup">(authMode);
  const [step, setStep] = useState<"form" | "otp">("form");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [otp, setOtp] = useState("");
  const [devCode, setDevCode] = useState("");
  const [userId, setUserId] = useState("");
  // Option de secours : affichée automatiquement si l'envoi du code échoue ou est retardé.
  const [fallback, setFallback] = useState<{ code: string; reason: string } | null>(null);

  const [form, setForm] = useState({
    email: "",
    password: "",
    name: "",
    username: "",
    gender: "female",
    birthDate: "",
    countryCode: "BF",
    neighborhood: "",
    profession: "",
    bio: "",
    ref: "",
  });

  useEffect(() => {
    if (authOpen) {
      setMode(authMode);
      setStep("form");
      setError("");
      setOtp("");
      setFallback(null);
    }
  }, [authOpen, authMode]);

  // Pré-remplissage du lien / code de parrainage (?ref=... ou code saisi)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("ref");
    const stored = localStorage.getItem("kora_ref");
    const slug = normalizeReferralSlug(fromUrl || stored);
    if (slug) {
      setForm((curr) => ({ ...curr, ref: slug }));
      if (fromUrl) localStorage.setItem("kora_ref", slug);
    }
  }, []);

  const lockedCountryName = countryName(LOCKED_COUNTRY_CODE, locale);

  const maxDate = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 18);
    return d.toISOString().slice(0, 10);
  }, []);

  if (!authOpen) return null;

  const update = (key: keyof typeof form, value: string) =>
    setForm((curr) => ({ ...curr, [key]: value }));

  /** Ouvre la session et, sans abonnement, affiche immédiatement l'écran de paiement. */
  async function finish(successMessage: string) {
    const boot = await refresh();
    closeAuth();
    if (boot?.user && !boot.user.hasSubscription) {
      openGate();
      notify("Connecté(e). Activez votre abonnement.");
    } else {
      notify(successMessage);
    }
  }

    /** Connexion / inscription : directement par le parcours e-mail local avec code OTP. */
  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (mode === "signup") {
        await localSignup();
      } else {
        await localLogin();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setLoading(false);
    }
  }

  /** Connexion : mot de passe si fourni, sinon réception d'un code par e-mail. */
  async function localLogin() {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.email, password: form.password || undefined }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? t("common.error"));
    if (data.requiresOtp) {
      const parsed = readOtpResponse(data);
      setUserId(parsed.userId);
      setDevCode(parsed.fallbackCode);
      setFallback(parsed.fallbackCode ? { code: parsed.fallbackCode, reason: parsed.fallbackReason } : null);
      setStep("otp");
      return;
    }
    await finish("Bienvenue sur Kora !");
  }

  /** Repli local : inscription classique avec code OTP. */
  async function localSignup() {
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, ref: form.ref }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? t("common.error"));
    const parsed = readOtpResponse(data);
    setUserId(parsed.userId);
    setDevCode(parsed.fallbackCode);
    setFallback(parsed.fallbackCode ? { code: parsed.fallbackCode, reason: parsed.fallbackReason } : null);
    setStep("otp");
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, code: otp }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? t("common.error"));
      await finish("Compte vérifié ! Bienvenue sur Kora.");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const parsed = readOtpResponse(data);
      setDevCode(parsed.fallbackCode);
      setFallback(parsed.fallbackCode ? { code: parsed.fallbackCode, reason: parsed.fallbackReason } : null);
      notify(t("auth.resend"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setLoading(false);
    }
  }


  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && closeAuth()}
    >
      <section
        className="auth-modal"
        role="dialog"
        aria-modal="true"
        aria-label={mode === "signup" ? t("auth.signup") : t("auth.login")}
      >
        <button className="icon-button modal-close" onClick={closeAuth} aria-label={t("common.close")}>
          <X size={20} />
        </button>

        <div className="auth-visual">
          <div className="non-clickable-logo">
            <Logo light />
          </div>
          <div className="auth-visual-copy">
            <span className="eyebrow light">KORA · 18+</span>
            <h2>
              Une rencontre.
              <br />
              Une vraie histoire.
            </h2>
            <p>
              Parcourez les profils librement. Connectez-vous avec votre adresse e-mail pour
              liker, commenter et publier.
            </p>
          </div>
          <div className="auth-visual-avatars">
            <span>Rejoignez la communauté Kora</span>
          </div>
        </div>

        <div className="auth-form-panel">
          {step === "otp" ? (
            <form onSubmit={verify} className="auth-form">
              <button type="button" className="text-button back-link" onClick={() => setStep("form")}>
                <ArrowLeft size={16} /> {t("common.back")}
              </button>
              <div className="auth-symbol">
                <Mail size={24} />
              </div>
              <h2>{t("auth.otpTitle")}</h2>
              <p className="muted">
                {t("auth.otpText")} <strong>{form.email}</strong>
              </p>

              {/* OPTION DE SECOURS : affichée automatiquement si l'e-mail n'arrive pas */}
              {fallback && (
                <div className="otp-fallback" role="status">
                  <div className="otp-fallback-head">
                    <ShieldCheck size={15} />
                    <strong>Option de secours</strong>
                  </div>
                  <p>
                    {fallback.reason || "L'envoi du code par e-mail est retardé ou a échoué."}{" "}
                    Saisissez le code ci-dessous, puis validez avec <strong>Confirmer</strong>.
                  </p>
                  <div className="otp-fallback-code">
                    <span>Code généré</span>
                    <strong>{fallback.code}</strong>
                  </div>
                </div>
              )}

              {!fallback && devCode && (
                <div className="dev-code">
                  <span>{t("auth.devCode")} :</span>
                  <strong>{devCode}</strong>
                </div>
              )}

              <label className="field-label" htmlFor="otp">
                Code à 6 chiffres
              </label>
              <input
                id="otp"
                className="input otp-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                required
                autoFocus
              />

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}

              <button className="button button-primary button-full" disabled={loading || otp.length !== 6}>
                {loading ? <Spinner /> : fallback ? <>Confirmer <ArrowRight size={17} /></> : <>{t("auth.verify")} <ArrowRight size={17} /></>}
              </button>

              <button type="button" className="text-button" onClick={resend} disabled={loading}>
                {t("auth.resend")}
              </button>
            </form>
          ) : (
            <form onSubmit={submit} className="auth-form">
              <div className="non-clickable-logo">
                <Logo compact />
              </div>
              <h2>{mode === "signup" ? t("auth.signup") : t("auth.login")}</h2>
              <p className="muted">
                {mode === "signup" ? "Par adresse e-mail avec code de vérification" : "Par e-mail et code de vérification"}
              </p>






                        <p className="field-hint">
                          Ce champ n&apos;est pas obligatoire : vous pouvez vous inscrire sans rien mettre.
                        </p>
        