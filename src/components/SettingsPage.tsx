"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  CreditCard,
  Globe2,
  HelpCircle,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  Mail,
  MapPin,
  MessageSquarePlus,
  Moon,
  Send,
  ShieldCheck,
  Sun,
  UserCog,
} from "lucide-react";
import { ALLOWED_LANGUAGES, LOCKED_COUNTRY_CODE, countryName, type SupportedLocale } from "@/lib/countries";
import { getPricing } from "@/lib/pricing";
import { useI18n } from "@/lib/i18n";
import { useApp } from "./AppProvider";
import { Avatar, Spinner } from "./ui";

type NotifPrefs = {
  likes: boolean;
  matches: boolean;
  messages: boolean;
  renewal: boolean;
};

type TicketSummary = {
  id: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  status: string;
  createdAt: string;
};

const DEFAULT_NOTIFS: NotifPrefs = {
  likes: true,
  matches: true,
  messages: true,
  renewal: true,
};

const SUPPORT_EMAIL = "support@kora.bf";

const FAQ_ITEMS = [
  {
    q: "Mon paiement Orange Money ou Wave a été débité mais l'accès n'est pas encore activé ?",
    a: "La validation par webhook prend généralement quelques secondes. Fermez puis rouvrez votre profil ou rechargez la page. Si le blocage persiste après 2 minutes, envoyez un ticket ci-dessous en choisissant « Problème de paiement Orange Money / Wave » avec votre numéro ou heure de transaction.",
  },
  {
    q: "Je ne reçois pas mon code OTP (e-mail ou Gmail) pour me connecter ?",
    a: "Vérifiez vos courriers indésirables (Spam / Promotions) sur Gmail, puis cliquez sur « Renvoyer le code ». Assurez-vous d'avoir saisi exactement la même adresse e-mail qu'à l'inscription.",
  },
  {
    q: "Pourquoi le genre et le pays (Burkina Faso) sont-ils verrouillés ?",
    a: "Pour garantir la sécurité des membres, éviter les fraudes tarifaires (1 150 FCFA Femmes / 2 150 FCFA Hommes) et maintenir un cloisonnement strict 100 % Burkina Faso, le genre et le pays de résidence ne peuvent pas être modifiés après inscription.",
  },
  {
    q: "Comment fonctionnent les notes vocales et les stories ?",
    a: "Dans la messagerie, appuyez sur le microphone pour enregistrer un vocal limité à 2 minutes maximum (avec lecture ×1.5 / ×2). Pour publier une story photo visible au Burkina Faso, utilisez le bouton « + » au centre de la barre inférieure.",
  },
  {
    q: "Comment signaler un faux profil ou un comportement inapproprié ?",
    a: "Utilisez le formulaire « Aide & Contacter l'agence / Support » ci-dessous en sélectionnant la catégorie « Signalement ou sécurité » et en précisant le pseudo concerné. L'agence intervient rapidement.",
  },
];

export function SettingsPage() {
  const router = useRouter();
  const { t, locale, setLocale } = useI18n();
  const {
    user,
    theme,
    toggleTheme,
    openAuth,
    openGate,
    refresh,
    notify,
  } = useApp();

  const [notifs, setNotifs] = useState<NotifPrefs>(DEFAULT_NOTIFS);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Support ticket form state
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState<"payment" | "login" | "bug" | "report" | "other">("payment");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sendingTicket, setSendingTicket] = useState(false);
  const [lastRef, setLastRef] = useState<string | null>(null);
  const [tickets, setTickets] = useState<TicketSummary[]>([]);

  useEffect(() => {
    const key = `kora_notifs_${user?.id ?? "guest"}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) setNotifs({ ...DEFAULT_NOTIFS, ...JSON.parse(saved) });
    } catch {
      /* ignore */
    }
  }, [user?.id]);

  useEffect(() => {
    if (user?.email) {
      setEmail((curr) => curr || user.email);
      fetch("/api/support", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { tickets: [] }))
        .then((data) => {
          if (Array.isArray(data.tickets)) setTickets(data.tickets);
        })
        .catch(() => {});
    }
  }, [user?.email]);

  function toggleNotif(key: keyof NotifPrefs) {
    setNotifs((curr) => {
      const next = { ...curr, [key]: !curr[key] };
      const storageKey = `kora_notifs_${user?.id ?? "guest"}`;
      localStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    });
    notify("Préférence de notification enregistrée.");
  }

  function prefillSupport(
    cat: "payment" | "login" | "bug" | "report" | "other",
    subj: string,
  ) {
    setCategory(cat);
    setSubject(subj);
    const el = document.getElementById("support-form-section");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function submitTicket(event: FormEvent) {
    event.preventDefault();
    setSendingTicket(true);
    try {
      const response = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, category, subject, message }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t("common.error"));

      setLastRef(data.ticket.reference);
      setSubject("");
      setMessage("");
      notify(`Demande transmise au support (${data.ticket.reference}).`);

      if (user) {
        const listRes = await fetch("/api/support", { cache: "no-store" });
        if (listRes.ok) {
          const listData = await listRes.json();
          setTickets(listData.tickets ?? []);
        }
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t("common.error"), "error");
    } finally {
      setSendingTicket(false);
    }
  }

  async function copySupportEmail() {
    await navigator.clipboard.writeText(SUPPORT_EMAIL);
    notify(`Adresse copiée : ${SUPPORT_EMAIL}`);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    await refresh();
    router.push("/");
    notify("Vous êtes déconnecté(e).");
  }

  const pricing = user
    ? getPricing(user.gender, LOCKED_COUNTRY_CODE)
    : null;

  return (
    <div className="standard-page settings-page">
      <div className="settings-topbar">
        <Link href="/profile" className="icon-button" aria-label={t("common.back")}>
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1>{t("settings.title")}</h1>
          <p>{t("settings.subtitle")}</p>
        </div>
      </div>

      <div className="settings-stack">
        {/* 1. GESTION DU PROFIL & RÈGLES VERROUILLÉES */}
        <section className="settings-card">
          <div className="settings-card-head">
            <span className="settings-card-icon">
              <UserCog size={19} />
            </span>
            <div>
              <h2>Profil &amp; Identité</h2>
              <p>Vos informations publiques, photos et protections de compte.</p>
            </div>
          </div>

          {user ? (
            <>
              <div className="settings-profile-row">
                <Avatar src={user.avatarUrl} name={user.name} size={52} online={user.isOnline} />
                <div className="settings-profile-copy">
                  <strong>{user.name}</strong>
                  <span>@{user.username} · {user.email}</span>
                  <small>
                    <MapPin size={12} /> {user.neighborhood || "Burkina Faso"} ·{" "}
                    {countryName(LOCKED_COUNTRY_CODE, locale)}
                  </small>
                </div>
                <Link href="/profile?edit=1" className="button button-primary button-small">
                  Modifier infos / photos
                </Link>
              </div>

              <div className="settings-locked-grid">
                <div className="settings-locked-item">
                  <span>Genre (verrouillé)</span>
                  <strong>
                    {user.gender === "female" ? "Femme" : "Homme"} <LockKeyhole size={13} />
                  </strong>
                </div>
                <div className="settings-locked-item">
                  <span>Résidence (verrouillée)</span>
                  <strong>
                    Burkina Faso <LockKeyhole size={13} />
                  </strong>
                </div>
                <div className="settings-locked-item">
                  <span>Âge vérifié (18+)</span>
                  <strong>
                    {user.age} ans <LockKeyhole size={13} />
                  </strong>
                </div>
              </div>
            </>
          ) : (
            <div className="settings-guest-box">
              <div>
                <strong>Vous n&apos;êtes pas encore connecté(e)</strong>
                <p>
                  Visite libre active (Burkina Faso). Connectez-vous pour gérer votre profil et
                  vos photos.
                </p>
              </div>
              <div className="settings-guest-actions">
                <button className="button button-primary button-small" onClick={() => openAuth("signup")}>
                  {t("auth.signup")}
                </button>
                <button className="button button-outline button-small" onClick={() => openAuth("login")}>
                  {t("auth.login")}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 2. APPARENCE (MODE SOMBRE / CLAIR) & LANGUE (7 LANGUES) */}
        <section className="settings-card">
          <div className="settings-card-head">
            <span className="settings-card-icon">
              {theme === "dark" ? <Moon size={19} /> : <Sun size={19} />}
            </span>
            <div>
              <h2>Apparence &amp; Langue</h2>
              <p>Thème visuel mémorisé et choix parmi les 7 langues officielles.</p>
            </div>
          </div>

          <div className="settings-row-item">
            <div className="settings-row-copy">
              <strong>{theme === "dark" ? t("theme.dark") : t("theme.light")}</strong>
              <span>Bascule instantanément entre le mode noir et le mode clair.</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={theme === "dark"}
              className={`kora-switch ${theme === "dark" ? "on" : ""}`}
              onClick={toggleTheme}
            >
              <span className="kora-switch-thumb">
                {theme === "dark" ? <Moon size={12} /> : <Sun size={12} />}
              </span>
            </button>
          </div>

          <div className="settings-subblock">
            <div className="settings-subblock-label">
              <Globe2 size={15} />
              <span>Langue de l&apos;application (7 langues)</span>
            </div>
            <div className="settings-lang-grid">
              {ALLOWED_LANGUAGES.map((lang) => {
                const active = locale === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    className={`settings-lang-pill ${active ? "active" : ""}`}
                    onClick={() => {
                      setLocale(lang.code as SupportedLocale);
                      notify(`Langue : ${lang.name}`);
                    }}
                  >
                    <span>{lang.flag}</span>
                    <span>{lang.name}</span>
                    {active && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3. NOTIFICATIONS */}
        <section className="settings-card">
          <div className="settings-card-head">
            <span className="settings-card-icon">
              <Bell size={19} />
            </span>
            <div>
              <h2>Notifications</h2>
              <p>Choisissez les alertes que vous souhaitez recevoir.</p>
            </div>
          </div>

          <div className="settings-toggle-list">
            {(
              [
                {
                  key: "likes",
                  title: "Likes & coups de cœur",
                  desc: "Quand un membre au Burkina Faso aime votre profil.",
                },
                {
                  key: "matches",
                  title: "Nouveaux matchs",
                  desc: "Alerte immédiate lors d'un coup de cœur réciproque.",
                },
                {
                  key: "messages",
                  title: "Messages & notes vocales",
                  desc: "Nouveaux messages texte, photos et vocaux (2 min max).",
                },
                {
                  key: "renewal",
                  title: "Rappel d'abonnement (3 jours avant fin)",
                  desc: "Notification automatique avant la fin des 30 jours.",
                },
              ] as const
            ).map((item) => (
              <div className="settings-row-item" key={item.key}>
                <div className="settings-row-copy">
                  <strong>{item.title}</strong>
                  <span>{item.desc}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notifs[item.key]}
                  className={`kora-switch ${notifs[item.key] ? "on" : ""}`}
                  onClick={() => toggleNotif(item.key)}
                >
                  <span className="kora-switch-thumb" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 4. ABONNEMENT MENSUEL (ORANGE MONEY & WAVE) */}
        <section className="settings-card">
          <div className="settings-card-head">
            <span className="settings-card-icon">
              <CreditCard size={19} />
            </span>
            <div>
              <h2>Abonnement mensuel</h2>
              <p>Burkina Faso · Paiement sécurisé via Orange Money et Wave.</p>
            </div>
          </div>

          <div className="settings-sub-box">
            <div className="settings-sub-tariffs">
              <span className="tariff-chip">Femmes : 1 150 FCFA / mois</span>
              <span className="tariff-chip">Hommes : 2 150 FCFA / mois</span>
            </div>

            {user?.hasSubscription ? (
              <div className="settings-sub-active">
                <CheckCircle2 size={20} className="trend-green" />
                <div>
                  <strong>Abonnement actif ({pricing?.formatted ?? "Mensuel"})</strong>
                  <span>
                    {user.subscriptionExpiresAt
                      ? `Valable jusqu'au ${new Date(user.subscriptionExpiresAt).toLocaleDateString("fr-FR", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}`
                      : "Accès complet débloqué"}
                  </span>
                </div>
              </div>
            ) : (
              <div className="settings-sub-inactive">
                <div>
                  <strong>
                    {user
                      ? `Pass mensuel requis pour interagir (${pricing?.formatted})`
                      : "Visite libre — abonnement requis pour liker ou discuter"}
                  </strong>
                  <span>Activez en 1 clic avec Wave ou Orange Money.</span>
                </div>
                <button
                  type="button"
                  className="button button-primary button-small"
                  onClick={() => (user ? openGate() : openAuth("signup"))}
                >
                  {user ? "Activer via Orange Money / Wave" : "Se connecter"}
                  <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        </section>

        {/* 5. AIDE & CONTACTER L'AGENCE / SUPPORT */}
        <section className="settings-card support-section" id="support-form-section">
          <div className="settings-card-head">
            <span className="settings-card-icon">
              <LifeBuoy size={19} />
            </span>
            <div>
              <h2>{t("settings.help")}</h2>
              <p>
                Un souci de paiement Orange Money/Wave, de connexion Gmail/e-mail ou un bug ?
                Contactez directement notre équipe.
              </p>
            </div>
          </div>

          {/* Raccourcis d'assistance directe */}
          <div className="support-shortcuts">
            <button
              type="button"
              className="support-shortcut-btn"
              onClick={() =>
                prefillSupport("payment", "Problème de paiement Orange Money / Wave")
              }
            >
              <CreditCard size={16} />
              <span>Problème Orange Money / Wave</span>
              <ChevronRight size={15} />
            </button>
            <button
              type="button"
              className="support-shortcut-btn"
              onClick={() =>
                prefillSupport("login", "Difficulté de connexion / code OTP Gmail")
              }
            >
              <Mail size={16} />
              <span>Souci de connexion / Gmail</span>
              <ChevronRight size={15} />
            </button>
            <button
              type="button"
              className="support-shortcut-btn"
              onClick={() => prefillSupport("report", "Signalement ou question sécurité")}
            >
              <ShieldCheck size={16} />
              <span>Signalement ou sécurité</span>
              <ChevronRight size={15} />
            </button>
          </div>

          {/* Contact direct agence par e-mail */}
          <div className="support-direct-card">
            <div>
              <small>E-mail direct de l&apos;agence (Burkina Faso)</small>
              <strong>{SUPPORT_EMAIL}</strong>
            </div>
            <div className="support-direct-actions">
              <button type="button" className="button button-outline button-small" onClick={copySupportEmail}>
                <Copy size={14} /> Copier
              </button>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Assistance Kora")}`}
                className="button button-primary button-small"
              >
                <Mail size={14} /> Écrire
              </a>
            </div>
          </div>

          {/* Formulaire de ticket d'assistance */}
          <form className="support-form" onSubmit={submitTicket}>
            <div className="support-form-title">
              <MessageSquarePlus size={16} />
              <strong>Envoyer un message direct au support</strong>
            </div>

            {lastRef && (
              <div className="support-success-banner" role="status">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Ticket enregistré ({lastRef})</strong>
                  <span>
                    Notre équipe support a bien reçu votre demande et vous répondra par e-mail.
                  </span>
                </div>
              </div>
            )}

            <div className="form-grid">
              <label>
                <span className="field-label">Votre adresse e-mail</span>
                <input
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@gmail.com"
                  required
                />
              </label>

              <label>
                <span className="field-label">Type de difficulté</span>
                <select
                  className="input"
                  value={category}
                  onChange={(e) =>
                    setCategory(
                      e.target.value as "payment" | "login" | "bug" | "report" | "other",
                    )
                  }
                >
                  <option value="payment">Paiement Orange Money / Wave</option>
                  <option value="login">Connexion / E-mail / Gmail / OTP</option>
                  <option value="bug">Bug ou problème technique</option>
                  <option value="report">Signalement d&apos;un profil</option>
                  <option value="other">Autre question</option>
                </select>
              </label>
            </div>

            <label>
              <span className="field-label">Objet de votre demande</span>
              <input
                className="input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex: Paiement Wave effectué mais non activé"
                minLength={3}
                maxLength={140}
                required
              />
            </label>

            <label>
              <span className="field-label">Détails (expliquez le blocage)</span>
              <textarea
                className="input"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Décrivez votre problème (heure du paiement, numéro utilisé, capture ou message d'erreur)…"
                minLength={10}
                maxLength={2000}
                required
              />
            </label>

            <button type="submit" className="button button-primary" disabled={sendingTicket}>
              {sendingTicket ? (
                <Spinner size={16} />
              ) : (
                <>
                  <Send size={15} /> Envoyer au support de l&apos;agence
                </>
              )}
            </button>
          </form>

          {tickets.length > 0 && (
            <div className="support-history">
              <span className="field-label">Vos demandes récentes</span>
              {tickets.slice(0, 3).map((ticket) => (
                <div key={ticket.id} className="support-history-item">
                  <div>
                    <strong>{ticket.subject}</strong>
                    <small>
                      Réf. KORA-{ticket.id.slice(0, 6).toUpperCase()} ·{" "}
                      {new Date(ticket.createdAt).toLocaleDateString("fr-FR")}
                    </small>
                  </div>
                  <span className="ticket-status-pill">Ouvert</span>
                </div>
              ))}
            </div>
          )}

          {/* FAQ Rapide */}
          <div className="faq-block">
            <div className="support-form-title">
              <HelpCircle size={16} />
              <strong>Questions fréquentes (FAQ rapide)</strong>
            </div>
            <div className="faq-list">
              {FAQ_ITEMS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={idx} className={`faq-item ${open ? "open" : ""}`}>
                    <button
                      type="button"
                      className="faq-question"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      aria-expanded={open}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={16} />
                    </button>
                    {open && <p className="faq-answer">{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. DÉCONNEXION */}
        {user && (
          <section className="settings-card settings-logout-card">
            <button
              type="button"
              className="button button-danger button-full"
              onClick={() => void logout()}
            >
              <LogOut size={17} />
              {t("auth.logout")}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
