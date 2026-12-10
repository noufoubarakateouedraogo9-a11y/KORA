"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Flag,
  Link2,
  LockKeyhole,
  Plus,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  UserPlus,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { AmbassadorStats } from "@/lib/types";
import { useApp } from "./AppProvider";
import { Avatar, Spinner } from "./ui";

type ModerationAccount = {
  userId: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  moderationStatus: string;
  restrictionCount: number;
  restrictionReason: string;
  appealMessage: string;
  appealStatus: string;
  reportCount: number;
  lastReportAt: string | null;
};

type InviteSnapshot = {
  slug: string;
  visits: number;
  accountsCreated: number;
  pendingAccounts: number;
  lastAccountAt: string | null;
  checkedAt: string;
};

type PaymentRequest = {
  id: string;
  userId: string;
  name: string;
  email: string;
  gender: string;
  neighborhood: string;
  amount: string;
  currency: string;
  provider: string;
  status: string;
  paymentMessage: string;
  requestedAt: string | null;
  expiresAt: string | null;
};

const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "En attente", tone: "warn" },
  active: { label: "Approuvé", tone: "ok" },
  cancelled: { label: "Refusé", tone: "danger" },
};

const STATUS_LABEL: Record<string, { label: string; tone: string }> = {
  active: { label: "Actif", tone: "ok" },
  restricted: { label: "Restreint", tone: "warn" },
  banned: { label: "Banni", tone: "danger" },
};

const APPEAL_LABEL: Record<string, string> = {
  none: "Aucune contestation",
  pending: "Contestation en attente",
  approved: "Contestation acceptée",
  rejected: "Contestation refusée",
};

function appBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  return configured || window.location.origin;
}

function referralLink(base: string, slug: string) {
  return `${base}/?ref=${encodeURIComponent(slug)}&signup=1`;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Repli ci-dessous
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

function timeAgo(iso: string | null) {
  if (!iso) return null;
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "à l'instant";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

function InviteCard() {
  const { notify } = useApp();
  const [invite, setInvite] = useState<InviteSnapshot | null>(null);
  const [live, setLive] = useState(false);
  const [bump, setBump] = useState(0);
  const [copied, setCopied] = useState(false);
  const [base, setBase] = useState("");
  const previousCount = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBase(appBaseUrl());
  }, []);

  useEffect(() => {
    let source: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    const apply = (next: InviteSnapshot) => {
      if (stopped) return;
      if (previousCount.current !== null && next.accountsCreated > previousCount.current) {
        setBump(next.accountsCreated - previousCount.current);
      }
      previousCount.current = next.accountsCreated;
      setInvite(next);
      setLive(true);
    };

    const startPolling = () => {
      if (poll || stopped) return;
      const tick = async () => {
        try {
          const response = await fetch("/api/admin/invite", { cache: "no-store" });
          if (response.ok) apply((await response.json()).invite);
        } catch {
          if (!stopped) setLive(false);
        }
      };
      void tick();
      poll = setInterval(() => void tick(), 3000);
    };

    if (typeof EventSource === "undefined") {
      startPolling();
    } else {
      source = new EventSource("/api/admin/invite/stream");
      source.onmessage = (event) => {
        try {
          apply(JSON.parse(event.data) as InviteSnapshot);
        } catch {
          // Heartbeat
        }
      };
      source.onerror = () => {
        source?.close();
        source = null;
        if (!stopped) setLive(false);
        startPolling();
      };
    }

    return () => {
      stopped = true;
      source?.close();
      if (poll) clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    if (!bump) return;
    const timer = setTimeout(() => setBump(0), 2400);
    return () => clearTimeout(timer);
  }, [bump]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const link = invite && base ? referralLink(base, invite.slug) : "";
  const lastAccount = timeAgo(invite?.lastAccountAt ?? null);

  async function copyLink() {
    if (!link) return;
    if (await copyText(link)) {
      setCopied(true);
      notify("Lien d'invitation copié.");
    } else {
      inputRef.current?.select();
      notify("Copie automatique impossible : le lien est sélectionné.", "error");
    }
  }

  async function shareLink() {
    if (!link) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Kora",
          text: "Crée ton compte sur Kora avec ce lien :",
          url: link,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyLink();
  }

  return (
    <section className="invite-card" aria-label="Lien d'invitation">
      <div className="invite-card-top">
        <div>
          <span className="invite-eyebrow">
            <Sparkles size={13} /> LIEN D&apos;INVITATION PRINCIPAL
          </span>
          <h2>Faites créer des comptes avec votre lien direct</h2>
          <p>
            Copiez et envoyez ce lien : chaque personne arrive directement sur la création de compte.
          </p>
        </div>
        <span className={`invite-live ${live ? "on" : ""}`}>
          <i />
          {live ? "En direct" : "Connexion…"}
        </span>
      </div>

      <div className="invite-link-row">
        <div className="invite-link-field">
          <Link2 size={16} />
          <input
            ref={inputRef}
            readOnly
            value={link || "Génération du lien…"}
            onFocus={(event) => event.currentTarget.select()}
            aria-label="Lien d'invitation"
          />
        </div>
        <div className="invite-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => void copyLink()}
            disabled={!link}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copié" : "Copier le lien"}
          </button>
          <button
            type="button"
            className="button button-outline"
            onClick={() => void shareLink()}
            disabled={!link}
          >
            <Share2 size={16} />
            Envoyer
          </button>
        </div>
      </div>

      <div className="invite-stats">
        <div className="invite-stat main">
          <span className="invite-stat-label">Comptes créés via ce lien</span>
          <strong className={`invite-count ${bump ? "bumped" : ""}`} aria-live="polite">
            {invite ? invite.accountsCreated : "—"}
            {bump > 0 && <em className="invite-bump">+{bump}</em>}
          </strong>
          <small>{lastAccount ? `Dernier compte créé ${lastAccount}` : "Aucun compte pour le moment"}</small>
        </div>
        <div className="invite-stat">
          <span className="invite-stat-label">Visites du lien</span>
          <strong>{invite ? invite.visits : "—"}</strong>
          <small>Personnes ayant ouvert le lien</small>
        </div>
        <div className="invite-stat">
          <span className="invite-stat-label">En attente</span>
          <strong>{invite ? invite.pendingAccounts : "—"}</strong>
          <small>E-mail pas encore confirmé</small>
        </div>
      </div>

      <p className="invite-footnote">
        Mise à jour automatique en temps réel
        {invite ? ` · dernière vérification à ${new Date(invite.checkedAt).toLocaleTimeString("fr-FR")}` : ""}
      </p>
    </section>
  );
}

/**
 * ESPACE ADMINISTRATEUR — protégé par le code secret (014978).
 * Si un mauvais code est saisi, affiche exactement "Accès impossible".
 */
export function AdminPage() {
  const { t } = useI18n();
  const { notify } = useApp();
  const [unlocked, setUnlocked] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const [tab, setTab] = useState<"links" | "moderation" | "payments">("links");
  const [base, setBase] = useState("");
  const [ambassadors, setAmbassadors] = useState<AmbassadorStats[]>([]);
  const [accounts, setAccounts] = useState<ModerationAccount[]>([]);
  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [paymentBusy, setPaymentBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [modal, setModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "" });

  useEffect(() => {
    setBase(appBaseUrl());
  }, []);

  // Vérification initiale de l'accès admin
  useEffect(() => {
    let active = true;
    fetch("/api/admin/unlock", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (active) setUnlocked(Boolean(data.unlocked));
      })
      .catch(() => {
        if (active) setUnlocked(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [linksRes, modRes, payRes] = await Promise.all([
        fetch("/api/admin/ambassadors", { cache: "no-store" }),
        fetch("/api/admin/moderation", { cache: "no-store" }),
        fetch("/api/admin/payments", { cache: "no-store" }),
      ]);
      if (linksRes.status === 403 || modRes.status === 403 || payRes.status === 403) {
        setUnlocked(false);
        return;
      }
      if (linksRes.ok) setAmbassadors((await linksRes.json()).ambassadors ?? []);
      if (modRes.ok) setAccounts((await modRes.json()).accounts ?? []);
      if (payRes.ok) setPayments((await payRes.json()).requests ?? []);
    } catch {
      // Nouvelle tentative au prochain tick
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [unlocked, load]);

  async function submitAdminCode(event: FormEvent) {
    event.preventDefault();
    setUnlocking(true);
    setCodeError("");
    try {
      const response = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.unlocked) {
        setCodeError("Accès impossible");
        setCode("");
        return;
      }
      setCode("");
      setCodeError("");
      setUnlocked(true);
    } catch {
      setCodeError("Accès impossible");
    } finally {
      setUnlocking(false);
    }
  }

  async function lockAdmin() {
    await fetch("/api/admin/unlock", { method: "DELETE" });
    setUnlocked(false);
    setAmbassadors([]);
    setAccounts([]);
    setPayments([]);
    notify("Espace administrateur verrouillé.");
  }

  async function createAmbassadorDirect(nameValue: string, emailValue = "") {
    const clean = nameValue.trim();
    if (clean.length < 2) {
      notify("Saisissez au moins 2 caractères pour le nom.", "error");
      return false;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/ambassadors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean, email: emailValue }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      await load();
      notify(`Lien d'inscription généré pour ${clean}.`);
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : t("common.error"), "error");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAdd(event: FormEvent) {
    event.preventDefault();
    if (await createAmbassadorDirect(quickName)) {
      setQuickName("");
    }
  }

  async function handleModalAdd(event: FormEvent) {
    event.preventDefault();
    if (await createAmbassadorDirect(form.name, form.email)) {
      setForm({ name: "", email: "" });
      setModal(false);
    }
  }

  async function copy(link: string, id?: string) {
    if (await copyText(link)) {
      if (id) {
        setCopiedId(id);
        setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
      }
      notify(t("common.copied"));
    } else {
      notify("Copie automatique impossible dans cette fenêtre.", "error");
    }
  }

  async function share(ambassador: AmbassadorStats) {
    const link = referralLink(base, ambassador.slug);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Kora",
          text: `Crée ton compte sur Kora avec le lien de ${ambassador.name} :`,
          url: link,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copy(link, ambassador.id);
  }

  async function toggleAmbassador(ambassador: AmbassadorStats) {
    const response = await fetch("/api/admin/ambassadors", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ambassador.id, isActive: !ambassador.isActive }),
    });
    if (response.ok) {
      await load();
      notify(ambassador.isActive ? "Lien désactivé." : "Lien activé.");
    } else {
      notify(t("common.error"), "error");
    }
  }

  async function decidePayment(id: string, action: "approve" | "reject") {
    setPaymentBusy(id);
    try {
      const response = await fetch("/api/admin/payments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      await load();
      notify(action === "approve" ? "Abonnement approuvé et activé." : "Demande de paiement refusée.");
    } catch (error) {
      notify(error instanceof Error ? error.message : t("common.error"), "error");
    } finally {
      setPaymentBusy(null);
    }
  }

  async function moderate(userId: string, action: "reactivate" | "reject_appeal" | "restrict" | "ban") {
    setBusyId(userId);
    try {
      const response = await fetch("/api/admin/moderation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      await load();
      notify(
        action === "reactivate"
          ? "Compte réactivé."
          : action === "reject_appeal"
            ? "Contestation refusée."
            : action === "ban"
              ? "Compte définitivement banni."
              : "Compte restreint.",
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : t("common.error"), "error");
    } finally {
      setBusyId(null);
    }
  }

  // Vérification initiale
  if (unlocked === null) {
    return (
      <div className="standard-page">
        <div className="loading-block">
          <Spinner />
        </div>
      </div>
    );
  }

  // Écran verrouillé : demande le code administrateur
  if (!unlocked) {
    return (
      <div className="standard-page">
        <div className="admin-lock-gate">
          <div className="auth-symbol">
            <LockKeyhole size={24} />
          </div>
          <h1>Accès administrateur</h1>
          <p>Entrez le code administrateur pour ouvrir le tableau de bord.</p>

          <form onSubmit={submitAdminCode} className="admin-lock-form">
            <input
              className="input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                if (codeError) setCodeError("");
              }}
              placeholder="Code administrateur"
              required
              autoFocus
            />
            {codeError && (
              <p className="admin-secret-error" role="alert">
                {codeError}
              </p>
            )}
            <button
              type="submit"
              className="button button-primary button-full"
              disabled={unlocking || !code.trim()}
            >
              {unlocking ? <Spinner size={16} /> : "Ouvrir l'espace administrateur"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const visits = ambassadors.reduce((sum, item) => sum + item.visits, 0);
  const signups = ambassadors.reduce((sum, item) => sum + item.signups, 0);
  const subscribers = ambassadors.reduce((sum, item) => sum + item.payingSubscribers, 0);
  const pendingPayments = payments.filter((item) => item.status === "pending").length;
  const pendingAppeals = accounts.filter(
    (item) => item.appealStatus === "pending" && item.moderationStatus === "restricted",
  ).length;

  return (
    <div className="standard-page admin-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            <UsersRound size={13} /> Espace administrateur
          </span>
          <h1>
            Tableau de bord<span className="heading-dot">.</span>
          </h1>
          <p>Parrainages, liens d&apos;inscription ambassadeurs et modération des comptes.</p>
        </div>
        <div className="admin-heading-actions">
          <button className="button button-outline" onClick={() => void lockAdmin()}>
            <LockKeyhole size={16} />
            Verrouiller
          </button>
          <button className="button button-primary" onClick={() => setModal(true)}>
            <Plus size={17} />
            Ajouter un ambassadeur
          </button>
        </div>
      </div>

      <InviteCard />

      <div className="admin-tabs">
        <button className={tab === "links" ? "active" : ""} onClick={() => setTab("links")}>
          Parrainages &amp; ambassadeurs ({ambassadors.length})
        </button>
        <button className={tab === "payments" ? "active" : ""} onClick={() => setTab("payments")}>
          Paiements
          {pendingPayments > 0 && (
            <span className="admin-tab-badge warn">{pendingPayments}</span>
          )}
        </button>
        <button className={tab === "moderation" ? "active" : ""} onClick={() => setTab("moderation")}>
          Modération
          {pendingAppeals > 0 && <span className="admin-tab-badge">{pendingAppeals}</span>}
        </button>
      </div>

      {tab === "links" ? (
        <>
          {/* Générateur rapide par nom : génère un lien d'inscription direct vers KORA */}
          <form onSubmit={handleQuickAdd} className="admin-quick-add">
            <div className="admin-quick-input-wrap">
              <UserPlus size={17} />
              <input
                className="input"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder="Saisissez le nom d'un ambassadeur (ex. Salimata Ouédraogo)…"
                minLength={2}
                maxLength={100}
                required
              />
            </div>
            <button type="submit" className="button button-primary" disabled={saving || quickName.trim().length < 2}>
              {saving ? <Spinner size={16} /> : <Link2 size={16} />}
              Générer le lien d&apos;inscription
            </button>
          </form>

          <div className="live-indicator">
            <i />
            Suivi en temps réel
            <span>Actualisation automatique toutes les 3 s</span>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-icon">
                <UsersRound size={20} />
              </span>
              <span>Personnes entrées / inscrites</span>
              <strong>{signups}</strong>
              <small>Total des comptes créés via les liens</small>
            </div>
            <div className="stat-card">
              <span className="stat-icon">
                <Link2 size={20} />
              </span>
              <span>Visites sur les liens</span>
              <strong>{visits}</strong>
              <small>Clics et arrivées sur les liens ?ref=…</small>
            </div>
            <div className="stat-card">
              <span className="stat-icon">
                <ShieldCheck size={20} />
              </span>
              <span>Abonnements validés</span>
              <strong>{subscribers}</strong>
              <small>Membres abonnés issus des parrainages</small>
            </div>
          </div>

          <section className="ambassador-table-card">
            <div className="table-heading">
              <div>
                <h3>Suivi des ambassadeurs ({ambassadors.length})</h3>
                <p>
                  Chaque personne dispose de son lien d&apos;inscription direct : le compteur s&apos;incrémente
                  en temps réel pour afficher exactement combien de personnes chaque personne a fait entrer avec son lien.
                </p>
              </div>
              <span className="table-count">{ambassadors.length} personne(s)</span>
            </div>

            <div className="table-scroll">
              <table className="ambassador-table">
                <thead>
                  <tr>
                    <th>Nom</th>
                    <th>Lien d&apos;inscription direct</th>
                    <th>Personnes entrées / inscrites</th>
                    <th>Visites sur le lien</th>
                    <th>Abonnés validés</th>
                    <th>Statut</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {ambassadors.map((ambassador, index) => {
                    const directUrl = base ? referralLink(base, ambassador.slug) : ambassador.referralUrl;
                    return (
                      <tr key={ambassador.id}>
                        <td>
                          <div className="ambassador-name">
                            <span className={`ambassador-avatar tone-${index % 3}`}>
                              {ambassador.name
                                .split(" ")
                                .map((part) => part[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                            <div>
                              <strong>{ambassador.name}</strong>
                              <small>{ambassador.email ?? "Lien direct"}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="referral-link">
                            <Link2 size={14} />
                            <span title={directUrl}>/?ref={ambassador.slug}&amp;signup=1</span>
                            <button
                              type="button"
                              onClick={() => void copy(directUrl, ambassador.id)}
                              aria-label="Copier le lien"
                              title="Copier le lien"
                            >
                              {copiedId === ambassador.id ? <Check size={14} /> : <Copy size={14} />}
                            </button>
                          </div>
                        </td>
                        <td>
                          <strong className="table-number">{ambassador.signups}</strong>
                        </td>
                        <td>
                          <strong className="table-number">{ambassador.visits}</strong>
                        </td>
                        <td>
                          <strong className="table-number">{ambassador.payingSubscribers}</strong>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`status-toggle ${ambassador.isActive ? "active" : ""}`}
                            onClick={() => void toggleAmbassador(ambassador)}
                          >
                            {ambassador.isActive ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                            {ambassador.isActive ? "Actif" : "Inactif"}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => void share(ambassador)}
                            title="Envoyer le lien"
                          >
                            <ArrowUpRight size={17} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {loading && !ambassadors.length && (
                <div className="table-loading">
                  <Spinner />
                </div>
              )}
              {!loading && !ambassadors.length && (
                <p className="table-empty">
                  Aucun ambassadeur pour le moment. Saisissez un nom ci-dessus pour générer un premier lien.
                </p>
              )}
            </div>
          </section>
        </>
      ) : (
        <>
          <div className="live-indicator">
            <i />
            Modération en temps réel
            <span>Comptes signalés, restreints et bannis</span>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-icon warn">
                <Flag size={20} />
              </span>
              <span>Comptes signalés</span>
              <strong>{accounts.length}</strong>
              <small>Au moins un signalement</small>
            </div>
            <div className="stat-card">
              <span className="stat-icon warn">
                <ShieldAlert size={20} />
              </span>
              <span>Comptes restreints</span>
              <strong>{accounts.filter((item) => item.moderationStatus === "restricted").length}</strong>
              <small>Publication et messages désactivés</small>
            </div>
            <div className="stat-card">
              <span className="stat-icon danger">
                <ShieldAlert size={20} />
              </span>
              <span>Comptes bannis</span>
              <strong>{accounts.filter((item) => item.moderationStatus === "banned").length}</strong>
              <small>Définitif, sans retour possible</small>
            </div>
          </div>

          <section className="moderation-list">
            {accounts.length ? (
              accounts.map((account) => {
                const status = STATUS_LABEL[account.moderationStatus] ?? STATUS_LABEL.active;
                return (
                  <article key={account.userId} className="moderation-card">
                    <div className="moderation-head">
                      <Avatar src={account.avatarUrl} name={account.name} size={44} />
                      <div className="moderation-copy">
                        <strong>
                          {account.name} <span>@{account.username}</span>
                        </strong>
                        <small>
                          {account.reportCount} signalement(s) · {account.restrictionCount} restriction(s)
                        </small>
                      </div>
                      <span className={`moderation-status ${status.tone}`}>{status.label}</span>
                    </div>

                    {account.restrictionReason && (
                      <p className="moderation-detail">
                        <ShieldAlert size={14} /> {account.restrictionReason}
                      </p>
                    )}

                    {account.appealMessage && (
                      <div className="moderation-appeal-box">
                        <strong>
                          Justification du membre · {APPEAL_LABEL[account.appealStatus]}
                        </strong>
                        <p>{account.appealMessage}</p>
                      </div>
                    )}

                    <div className="moderation-actions">
                      <button
                        className="button button-outline button-small"
                        disabled={busyId === account.userId}
                        onClick={() => void moderate(account.userId, "reactivate")}
                      >
                        <ShieldCheck size={15} /> Réactiver
                      </button>
                      <button
                        className="button button-outline button-small"
                        disabled={busyId === account.userId || account.appealStatus !== "pending"}
                        onClick={() => void moderate(account.userId, "reject_appeal")}
                      >
                        Refuser la contestation
                      </button>
                      <button
                        className="button button-outline button-small"
                        disabled={busyId === account.userId}
                        onClick={() => void moderate(account.userId, "restrict")}
                      >
                        Restreindre
                      </button>
                      <button
                        className="button button-danger button-small"
                        disabled={busyId === account.userId || account.moderationStatus === "banned"}
                        onClick={() => void moderate(account.userId, "ban")}
                      >
                        <Flag size={15} /> Bannir définitivement
                      </button>
                    </div>
                  </article>
                );
              })
            ) : (
              <p className="table-empty">
                {loading ? "Chargement…" : "Aucun compte signalé pour le moment. La modération est à jour."}
              </p>
            )}
          </section>
        </>
      )}

      {tab === "payments" && (
        <>
          <div className="live-indicator">
            <i />
            Demandes de paiement
            <span>Vérifiez le message de dépôt, puis approuvez</span>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-icon warn">
                <Wallet size={20} />
              </span>
              <span>En attente de validation</span>
              <strong>{pendingPayments}</strong>
              <small>Dépôts Wave / Orange Money à confirmer</small>
            </div>
            <div className="stat-card">
              <span className="stat-icon">
                <Check size={20} />
              </span>
              <span>Abonnements approuvés</span>
              <strong>{payments.filter((item) => item.status === "active").length}</strong>
              <small>Accès activé pour 30 jours</small>
            </div>
            <div className="stat-card">
              <span className="stat-icon danger">
                <X size={20} />
              </span>
              <span>Refusés</span>
              <strong>{payments.filter((item) => item.status === "cancelled").length}</strong>
              <small>Demandes écartées</small>
            </div>
          </div>

          <section className="admin-payment-list">
            {payments.length ? (
              payments.map((req) => {
                const status = PAYMENT_STATUS[req.status] ?? PAYMENT_STATUS.pending;
                const amount = Number(req.amount);
                return (
                  <article key={req.id} className="admin-payment-card">
                    <div className="admin-payment-head">
                      <Avatar src={null} name={req.name} size={44} />
                      <div className="admin-payment-identity">
                        <strong>{req.name}</strong>
                        <span>{req.email}</span>
                      </div>
                      <span className={`moderation-status ${status.tone}`}>{status.label}</span>
                    </div>

                    <div className="admin-payment-meta">
                      <span>{req.gender === "female" ? "Femme" : "Homme"}</span>
                      <span>
                        {req.currency === "XOF"
                          ? `${Math.round(amount).toLocaleString("fr-FR")} FCFA`
                          : `${amount} ${req.currency}`}
                      </span>
                      <span>
                        {req.provider === "wave" ? "Wave" : "Orange Money"}
                      </span>
                      <span>{req.neighborhood || "Burkina Faso"}</span>
                    </div>

                    <div className="admin-payment-message">
                      <strong>Message de dépôt copié-collé par le membre</strong>
                      <p>{req.paymentMessage || "Aucun message fourni."}</p>
                    </div>

                    {req.status === "pending" ? (
                      <div className="admin-payment-actions">
                        <button
                          type="button"
                          className="button button-primary button-small"
                          disabled={paymentBusy === req.id}
                          onClick={() => void decidePayment(req.id, "approve")}
                        >
                          {paymentBusy === req.id ? <Spinner size={15} /> : <Check size={15} />}
                          Approuver et débloquer
                        </button>
                        <button
                          type="button"
                          className="button button-outline button-small"
                          disabled={paymentBusy === req.id}
                          onClick={() => void decidePayment(req.id, "reject")}
                        >
                          <X size={15} />
                          Refuser
                        </button>
                      </div>
                    ) : (
                      <p className="admin-payment-done">
                        {req.status === "active"
                          ? `Abonnement actif jusqu'au ${
                              req.expiresAt ? new Date(req.expiresAt).toLocaleDateString("fr-FR") : "—"
                            }.`
                          : "Cette demande a été refusée."}
                      </p>
                    )}
                  </article>
                );
              })
            ) : (
              <p className="table-empty">
                {loading
                  ? "Chargement…"
                  : "Aucune demande de paiement pour le moment. Les dépôts Wave / Orange Money apparaîtront ici automatiquement."}
              </p>
            )}
          </section>
        </>
      )}

      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setModal(false)}
        >
          <section className="ambassador-modal">
            <button className="icon-button modal-close" onClick={() => setModal(false)}>
              <X size={20} />
            </button>
            <div className="auth-symbol">
              <Plus size={22} />
            </div>
            <h2>Ajouter un ambassadeur</h2>
            <p className="muted">
              Saisissez le nom d&apos;une personne pour générer son lien d&apos;inscription direct vers Kora.
            </p>
            <form onSubmit={handleModalAdd}>
              <label>
                <span className="field-label">Nom de la personne</span>
                <input
                  className="input"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Ex. Noufou Ouédraogo"
                  minLength={2}
                  required
                  autoFocus
                />
              </label>
              <label>
                <span className="field-label">
                  E-mail <small>{t("common.optional")}</small>
                </span>
                <input
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  placeholder="ambassadeur@kora.bf"
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setModal(false)}
                >
                  {t("common.cancel")}
                </button>
                <button className="button button-primary" disabled={saving}>
                  {saving ? (
                    <Spinner />
                  ) : (
                    <>
                      <Send size={16} />
                      Générer le lien
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
