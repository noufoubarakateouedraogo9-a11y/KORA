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
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from "@/lib/firebase";
import { useApp } from "./AppProvider";
import { Logo, Spinner } from "./ui";

type GoogleIdentity = { idToken: string; email: string; displayName: string };

/** Applique la réponse OTP : mémorise l'éventuel code de secours renvoyé par le serveur. */
function readOtpResponse(data: Record<string, unknown>): { userId: string; fallbackCode: string; fallbackReason: string } {
  return {
    userId: typeof data.userId === "string" ? data.userId : "",
    fallbackCode: typeof data.fallbackCode === "string" ? data.fallbackCode : "",
    fallbackReason: typeof data.fallbackReason === "string" ? data.fallbackReason : "",
  };
}

/** Traduit un code d'erreur Firebase en message clair pour l'utilisateur. */
function firebaseError(err: unknown): { code: string; message: string } {
  const code = typeof err === "object" && err && "code" in err ? String((err as { code: string }).code) : "";
  const messages: Record<string, string> = {
    "auth/popup-closed-by-user": "Fenêtre Google fermée. Réessayez.",
    "auth/cancelled-popup-request": "Connexion annulée. Réessayez.",
    "auth/popup-blocked": "Popup bloquée. Autorisez les popups de ce site.",
    "auth/email-already-in-use": "Cet e-mail possède déjà un compte.",
    "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
    "auth/wrong-password": "E-mail ou mot de passe incorrect.",
    "auth/user-not-found": "Aucun compte avec cet e-mail.",
    "auth/invalid-email": "Adresse e-mail invalide.",
    "auth/weak-password": "Le mot de passe doit contenir au moins 6 caractères.",
    "auth/network-request-failed": "Connexion réseau impossible. Réessayez.",
    "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard.",
    "auth/internal-error": "Service temporairement indisponible.",
  };
  return { code, message: messages[code] ?? "Connexion impossible. Réessayez." };
}

export function AuthModal() {
  const { authOpen, authMode, closeAuth, refresh, notify, openGate } = useApp();
  const { t, locale } = useI18n();

  const [mode, setMode] = useState<"login" | "signup">(authMode);
  const [provider, setProvider] = useState<"google" | "email">("google");
  const [step, setStep] = useState<"form" | "otp">("form");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState("");
  const [otp, setOtp] = useState("");
  const [devCode, setDevCode] = useState("");
  const [userId, setUserId] = useState("");
  // Option de secours : affichée automatiquement si l'envoi du code échoue ou est retardé.
  const [fallback, setFallback] = useState<{ code: string; reason: string } | null>(null);
  const [googleIdentity, setGoogleIdentity] = useState<GoogleIdentity | null>(null);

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
      setProvider(authMode === "signup" ? "email" : "google");
      setStep("form");
      setError("");
      setOtp("");
      setFallback(null);
      setGoogleIdentity(null);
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

  /** Appelle la route sociale Firebase puis finalise (ou demande le formulaire). */
  async function callSocial(payload: Record<string, unknown>) {
    const response = await fetch("/api/auth/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (data.ok) {
      await finish("Bienvenue sur Kora !");
      return;
    }
    if (data.needsSignup) {
      setMode("signup");
      setProvider("google");
      setForm((curr) => ({
        ...curr,
        email: data.email ?? curr.email,
        name: curr.name || data.displayName || "",
      }));
      setError("");
      notify("Complétez votre profil pour continuer.");
      return;
    }
    throw new Error(data.error ?? t("common.error"));
  }

  /** Connexion Google via popup Firebase. */
  async function handleGoogle() {
    setGoogleBusy(true);
    setError("");
    try {
      const result = await signInWithGoogle();
      setGoogleIdentity({ idToken: result.idToken, email: result.email, displayName: result.displayName });
      setForm((curr) => ({
        ...curr,
        email: result.email,
        name: curr.name || result.displayName || "",
      }));
      await callSocial({
        idToken: result.idToken,
        mode: "login",
        ref: form.ref || undefined,
      });
    } catch (err) {
      const { code, message } = firebaseError(err);
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setError("");
      } else {
        setError(message);
      }
    } finally {
      setGoogleBusy(false);
    }
  }

  /** Inscription / connexion par e-mail + mot de passe (Firebase), repli sur l'OTP local. */
  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");

    // 1) Si Google a déjà vérifié la personne, on finalise avec le formulaire de profil.
    if (googleIdentity) {
      try {
        await callSocial({
          idToken: googleIdentity.idToken,
          mode: "signup",
          name: form.name,
          username: form.username || undefined,
          gender: form.gender,
          birthDate: form.birthDate,
          countryCode: form.countryCode,
          neighborhood: form.neighborhood,
          profession: form.profession,
          bio: form.bio || undefined,
          ref: form.ref || undefined,
        });
        return;
      } catch (err) {
        setError(err instanceof Error ? err.message : t("common.error"));
        return;
      } finally {
        setLoading(false);
      }
    }

    try {
      // 2) Firebase e-mail / mot de passe.
      let idToken = "";
      try {
        if (mode === "signup") {
          try {
            const created = await signUpWithEmail(form.email, form.password);
            idToken = created.idToken;
          } catch (signUpError) {
            const { code } = firebaseError(signUpError);
            if (code === "auth/email-already-in-use") {
              const signed = await signInWithEmail(form.email, form.password);
              idToken = signed.idToken;
            } else {
              throw signUpError;
            }
          }
        } else {
          const signed = await signInWithEmail(form.email, form.password);
          idToken = signed.idToken;
        }
      } catch (firebaseErr) {
        const { code } = firebaseError(firebaseErr);
        // Repli sur le parcours local avec code OTP (comptes préexistants, réseau).
        if (mode === "login" && ["auth/invalid-credential", "auth/user-not-found", "auth/wrong-password"].includes(code)) {
          await localLogin();
          return;
        }
        if (mode === "signup" && code !== "auth/email-already-in-use") {
          await localSignup();
          return;
        }
        throw firebaseErr;
      }

      await callSocial({
        idToken,
        mode,
        name: form.name,
        username: form.username || undefined,
        gender: form.gender,
        birthDate: form.birthDate,
        countryCode: form.countryCode,
        neighborhood: form.neighborhood,
        profession: form.profession,
        bio: form.bio || undefined,
        ref: form.ref || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setLoading(false);
    }
  }

  /** Repli local : connexion classique avec code OTP. */
  async function localLogin() {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.email, password: form.password }),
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

  const googleLocked = Boolean(googleIdentity);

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
              Parcourez les profils librement. Connectez-vous avec Google ou votre e-mail pour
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
                {mode === "signup" ? "Via Google ou adresse e-mail" : "Google ou e-mail / mot de passe"}
              </p>

              {/* Sélecteur Google / E-mail (Firebase Authentication) */}
              <div className="auth-provider-tabs">
                <button
                  type="button"
                  className={`auth-provider-btn gmail ${provider === "google" ? "active" : ""}`}
                  onClick={() => {
                    setProvider("google");
                    setError("");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12Z"
                    />
                  </svg>
                  Google
                </button>
                <button
                  type="button"
                  className={`auth-provider-btn ${provider === "email" ? "active" : ""}`}
                  onClick={() => {
                    setProvider("email");
                    setError("");
                  }}
                >
                  <Mail size={15} />
                  Adresse e-mail
                </button>
              </div>

              {googleIdentity && (
                <div className="google-verified-pill">
                  <ShieldCheck size={15} />
                  Compte Google vérifié · <strong>{googleIdentity.email}</strong>
                </div>
              )}

              {provider === "google" && !googleLocked ? (
                <>
                  {mode === "signup" && (
                    <div className="referral-field-group" style={{ marginBottom: 12 }}>
                      <label className="field-label" htmlFor="referral-google">
                        Lien ou code d&apos;inscription / parrainage <small>{t("common.optional")}</small>
                      </label>
                      <div className="input-wrap referral-input">
                        <Link2 size={16} />
                        <input
                          id="referral-google"
                          className="input"
                          value={form.ref}
                          onChange={(e) => update("ref", e.target.value)}
                          placeholder="Coller le lien de votre parrain ou son code (facultatif)"
                          maxLength={300}
                        />
                      </div>
                      {form.ref.trim() ? (
                        <p className="field-hint referral-hint">
                          <Check size={12} /> Inscription rattachée à ce lien de parrainage.
                        </p>
                      ) : (
                        <p className="field-hint">
                          Ce champ n&apos;est pas obligatoire : vous pouvez vous inscrire sans rien mettre.
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    className="button button-outline button-full google-signin-btn"
                    onClick={handleGoogle}
                    disabled={googleBusy}
                  >
                  {googleBusy ? (
                    <Spinner size={17} />
                  ) : (
                    <>
                      <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.5 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.65v3.02h3.88c2.27-2.09 3.55-5.17 3.55-8.89Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.94-2.91l-3.88-3.02c-1.08.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.29v3.09A12 12 0 0 0 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.22a7.2 7.2 0 0 1 0-4.44V6.69H1.29a12 12 0 0 0 0 10.62l3.99-3.09Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.77c1.77 0 3.35.61 4.6 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.69l3.99 3.09C6.22 6.88 8.87 4.77 12 4.77Z"
                        />
                      </svg>
                      Continuer avec Google
                    </>
                  )}
                </button>
                </>
              ) : (
                <>
                  <label className="field-label" htmlFor="email">
                    {t("auth.email")}
                  </label>
                  <div className="input-wrap">
                    <Mail size={17} />
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      className="input"
                      value={form.email}
                      onChange={(e) => update("email", e.target.value)}
                      placeholder="vous@exemple.com"
                      readOnly={googleLocked}
                      required
                    />
                  </div>

                  <label className="field-label" htmlFor="password">
                    {t("auth.password")}
                  </label>
                  <div className="input-wrap">
                    <LockKeyhole size={17} />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      className="input"
                      value={form.password}
                      onChange={(e) => update("password", e.target.value)}
                      placeholder="8 caractères minimum"
                      minLength={8}
                      required
                    />
                    <button type="button" className="input-action" onClick={() => setShowPassword(!showPassword)}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </>
              )}

              {mode === "signup" && (
                <>
                  <div className="form-grid">
                    <div>
                      <label className="field-label" htmlFor="name">
                        {t("auth.name")}
                      </label>
                      <div className="input-wrap">
                        <User size={17} />
                        <input
                          id="name"
                          className="input"
                          value={form.name}
                          onChange={(e) => update("name", e.target.value)}
                          placeholder="Prénom et nom"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="field-label" htmlFor="username">
                        Pseudo (@)
                      </label>
                      <input
                        id="username"
                        className="input"
                        value={form.username}
                        onChange={(e) => update("username", e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                        placeholder="Ex: noufou_b"
                        maxLength={30}
                      />
                    </div>
                  </div>

                  <span className="field-label">{t("auth.gender")}</span>
                  <div className="gender-options">
                    {(["female", "male"] as const).map((gender) => (
                      <button
                        type="button"
                        key={gender}
                        className={`gender-option ${form.gender === gender ? "selected" : ""}`}
                        onClick={() => update("gender", gender)}
                      >
                        {t(`auth.${gender}`)}
                        {form.gender === gender && <Check size={15} />}
                      </button>
                    ))}
                  </div>
                  <p className="field-hint">
                    <LockKeyhole size={12} /> {t("auth.genderLocked")}
                  </p>

                  <div className="form-grid">
                    <div>
                      <label className="field-label" htmlFor="birthDate">
                        {t("auth.birthDate")}
                      </label>
                      <input
                        id="birthDate"
                        type="date"
                        className="input"
                        max={maxDate}
                        value={form.birthDate}
                        onChange={(e) => update("birthDate", e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="country">
                        {t("auth.country")}
                      </label>
                      <div id="country" className="locked-country-box" aria-readonly="true">
                        <MapPin size={15} />
                        <span>{lockedCountryName}</span>
                        <LockKeyhole size={14} className="locked-country-lock" />
                      </div>
                    </div>
                  </div>

                  <div className="form-grid">
                    <div>
                      <label className="field-label" htmlFor="neighborhood">
                        {t("auth.neighborhood")}
                      </label>
                      <div className="input-wrap">
                        <MapPin size={16} />
                        <input
                          id="neighborhood"
                          className="input"
                          value={form.neighborhood}
                          onChange={(e) => update("neighborhood", e.target.value)}
                          placeholder="Ex: Somgandé, Ouaga 2000"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="field-label" htmlFor="profession">
                        {t("profile.profession")}
                      </label>
                      <input
                        id="profession"
                        className="input"
                        value={form.profession}
                        onChange={(e) => update("profession", e.target.value)}
                        placeholder="Ex: Architecte, Étudiant"
                        required
                      />
                    </div>
                  </div>

                  {/* Champ de lien / code d'inscription (parrainage) - OPTIONNEL */}
                  <div className="referral-field-group">
                    <label className="field-label" htmlFor="referral">
                      Lien ou code d&apos;inscription / parrainage <small>{t("common.optional")}</small>
                    </label>
                    <div className="input-wrap referral-input">
                      <Link2 size={16} />
                      <input
                        id="referral"
                        className="input"
                        value={form.ref}
                        onChange={(e) => update("ref", e.target.value)}
                        placeholder="Coller le lien de votre parrain ou son code (facultatif)"
                        maxLength={300}
                      />
                    </div>
                    {form.ref.trim() ? (
                      <p className="field-hint referral-hint">
                        <Check size={12} /> Inscription rattachée à ce lien de parrainage.
                      </p>
                    ) : (
                      <p className="field-hint">
                        Ce champ n&apos;est pas obligatoire : vous pouvez vous inscrire normalement sans rien mettre.
                      </p>
                    )}
                  </div>

                  <label className="adult-check">
                    <input type="checkbox" required />
                    <span>{t("auth.adult")}</span>
                    <ShieldCheck size={16} />
                  </label>
                </>
              )}

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}

              {/* Sur l'onglet Google, l'action est le bouton « Continuer avec Google ». */}
              {(provider === "email" || googleLocked) && (
                <button className="button button-primary button-full" disabled={loading}>
                  {loading ? (
                    <Spinner />
                  ) : (
                    <>
                      {googleLocked
                        ? "Finaliser mon inscription"
                        : mode === "signup"
                          ? t("auth.signup")
                          : t("auth.login")}
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              )}

              <p className="auth-switch">
                {mode === "signup" ? t("auth.haveAccount") : t("auth.noAccount")}{" "}
                <button
                  type="button"
                  onClick={() => {
                    const nextMode = mode === "signup" ? "login" : "signup";
                    setMode(nextMode);
                    setProvider(nextMode === "signup" ? "email" : "google");
                    setGoogleIdentity(null);
                    setError("");
                  }}
                >
                  {mode === "signup" ? t("auth.login") : t("auth.signup")}
                </button>
              </p>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
