"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  ChevronDown,
  Heart,
  Home,
  LogOut,
  MapPin,
  MessageCircle,
  Moon,
  Plus,
  Settings,
  Sparkles,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { ALLOWED_LANGUAGES, LOCKED_COUNTRY_CODE, countryName } from "@/lib/countries";
import { useI18n } from "@/lib/i18n";
import { useApp } from "./AppProvider";
import { AuthModal } from "./AuthModal";
import { LanguageModal } from "./LanguageModal";
import { SubscriptionGateModal } from "./SubscriptionGateModal";
import { StoryViewerModal } from "./StoryViewerModal";
import { CreateStoryModal } from "./CreateStoryModal";
import { AdminCodeModal } from "./AdminCodeModal";
import { PublishChoiceModal } from "./PublishChoiceModal";
import { CreatePostModal } from "./CreatePostModal";
import { ModerationNoticeModal } from "./ModerationNoticeModal";
import { Avatar, Logo } from "./ui";
import { InstallAppButton } from "./pwa/PwaInstall";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t, locale } = useI18n();
  const {
    user,
    loading,
    conversations,
    openAuth,
    openGate,
    refresh,
    notify,
    toasts,
    dismissToast,
    theme,
    toggleTheme,
  } = useApp();

  const [languageOpen, setLanguageOpen] = useState(false);
  const [profileMenu, setProfileMenu] = useState(false);
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [createPostOpen, setCreatePostOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishIntent, setPublishIntent] = useState<"photo" | "story" | null>(null);
  const [adminCodeOpen, setAdminCodeOpen] = useState(false);

  const unread = conversations.reduce((total, item) => total + item.unread, 0);
  const currentLang =
    ALLOWED_LANGUAGES.find((item) => item.code === locale) ?? ALLOWED_LANGUAGES[0];
  const displayCountry = countryName(LOCKED_COUNTRY_CODE, locale);

  useEffect(() => {
    setProfileMenu(false);
  }, [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    await refresh();
    router.push("/");
    notify("Déconnexion réussie.");
  }

  // Étape 1 : écran de choix style TikTok (photo/vidéo ou Story)
  function handlePublishClick() {
    setPublishOpen(true);
  }

  // Étape 2 : connexion (Gmail / e-mail) demandée SEULEMENT si non connecté, puis abonnement
  function handlePublishChoice(kind: "photo" | "story") {
    setPublishIntent(kind);
    setPublishOpen(false);
    if (!user) {
      openAuth("signup");
      notify("Connectez-vous via Gmail ou par e-mail pour publier.");
      return;
    }
    if (!user.hasSubscription) {
      openGate();
      return;
    }
    launchPublish(kind);
  }

  // Étape 3 : ouverture de l'écran de publication choisi
  function launchPublish(kind: "photo" | "story") {
    if (kind === "photo") setCreatePostOpen(true);
    else setCreateStoryOpen(true);
  }

  function handleGateClosed() {
    if (publishIntent && user?.hasSubscription) {
      launchPublish(publishIntent);
      setPublishIntent(null);
    }
  }

  return (
    <div className={`app-shell ${theme === "dark" ? "theme-dark" : "theme-light"}`}>
      <div className="workspace">
        <header className="topbar">
          {/* UNIQUE logo Kora cliquable (à côté de la localisation) : ouvre la fenêtre du code administrateur */}
          <div className="kora-location-group">
            <button
              type="button"
              className="kora-logo-secret-btn"
              onClick={() => setAdminCodeOpen(true)}
              title="Kora"
              aria-label="Kora"
            >
              <Logo compact />
            </button>
            <div className="country-chip topbar-country-visible">
              <MapPin size={14} />
              <span>{displayCountry}</span>
              <small>Burkina Faso uniquement</small>
            </div>
          </div>

          <div className={`topbar-actions${user ? "" : " is-guest"}`}>
            {/* Bouton d'installation PWA — masqué automatiquement si déjà installée */}
            <InstallAppButton variant="topbar" />

            <button
              className="icon-button topbar-theme-btn"
              onClick={toggleTheme}
              title={theme === "dark" ? t("theme.light") : t("theme.dark")}
              aria-label="Thème"
            >
              {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
            </button>

            <button
              className="language-button"
              onClick={() => setLanguageOpen(true)}
              title={t("lang.choose")}
            >
              <span className="lang-flag-chip">{currentLang.flag}</span>
              <span className="lang-code-text">{locale.toUpperCase()}</span>
              <ChevronDown size={13} />
            </button>

            <Link
              href="/messages"
              className="icon-button topbar-dm-btn"
              aria-label="Messages"
            >
              <MessageCircle size={20} />
              {unread > 0 && <span className="topbar-unread-badge">{unread}</span>}
            </Link>

            {user ? (
              <button
                className="topbar-avatar"
                onClick={() => setProfileMenu(!profileMenu)}
                aria-label="Menu du profil"
              >
                <Avatar src={user.avatarUrl} name={user.name} size={36} />
              </button>
            ) : (
              <button
                className="button button-primary button-small topbar-login-btn"
                onClick={() => openAuth("login")}
              >
                {t("auth.login")}
              </button>
            )}
          </div>
        </header>

        {profileMenu && user && (
          <>
            <div className="menu-dismiss" onClick={() => setProfileMenu(false)} />
            <div className="popover profile-popover">
              <div className="profile-popover-head">
                <Avatar src={user.avatarUrl} name={user.name} size={42} />
                <div>
                  <strong>{user.name}</strong>
                  <span>@{user.username}</span>
                </div>
              </div>
              <Link href="/profile">
                <UserRound size={17} />
                {t("nav.profile")}
              </Link>
              <Link href="/settings">
                <Settings size={17} />
                {t("nav.settings")}
              </Link>
              {!user.hasSubscription && (
                <button onClick={openGate}>
                  <Sparkles size={17} />
                  Activer mon abonnement
                </button>
              )}
              <button onClick={toggleTheme}>
                {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
                {theme === "dark" ? t("theme.light") : t("theme.dark")}
              </button>
              <button onClick={logout}>
                <LogOut size={17} />
                {t("auth.logout")}
              </button>
            </div>
          </>
        )}

        <main className="app-content">
          {loading && <div className="top-loading-bar" aria-hidden="true" />}
          {children}
        </main>
      </div>

      {/* UNIQUE barre de navigation horizontale fixe en bas (style TikTok) avec "+" au centre */}
      <nav className="tiktok-nav" aria-label="Navigation principale">
        <div className="tiktok-nav-inner">
          <Link href="/" className={`tk-item ${pathname === "/" ? "active" : ""}`}>
            <Home size={22} strokeWidth={pathname === "/" ? 2.4 : 1.9} />
            <span>{t("nav.discover")}</span>
          </Link>

          <Link
            href="/likes"
            className={`tk-item ${pathname.startsWith("/likes") ? "active" : ""}`}
          >
            <Heart size={22} strokeWidth={pathname.startsWith("/likes") ? 2.4 : 1.9} />
            <span>{t("nav.likes")}</span>
          </Link>

          {/* Bouton "+" exactement au centre de la barre */}
          <button
            type="button"
            className="tk-create"
            onClick={handlePublishClick}
            aria-label="Publier"
            title="Publier"
          >
            <span className="tk-create-inner">
              <Plus size={24} strokeWidth={2.8} />
            </span>
            <span className="tk-create-label">Publier</span>
          </button>

          <Link
            href="/messages"
            className={`tk-item ${pathname.startsWith("/messages") ? "active" : ""}`}
          >
            <span className="tk-icon-wrap">
              <MessageCircle
                size={22}
                strokeWidth={pathname.startsWith("/messages") ? 2.4 : 1.9}
              />
              {unread > 0 && <b>{unread > 9 ? "9+" : unread}</b>}
            </span>
            <span>{t("nav.messages")}</span>
          </Link>

          <Link
            href="/profile"
            className={`tk-item ${
              pathname.startsWith("/profile") || pathname.startsWith("/settings")
                ? "active"
                : ""
            }`}
          >
            <span className="tk-avatar">
              {user ? (
                <Avatar src={user.avatarUrl} name={user.name} size={24} />
              ) : (
                <UserRound size={22} strokeWidth={1.9} />
              )}
            </span>
            <span>{t("nav.profile")}</span>
          </Link>
        </div>
      </nav>

      <AuthModal />
      <LanguageModal open={languageOpen} onClose={() => setLanguageOpen(false)} />
      <SubscriptionGateModal />
      <StoryViewerModal />
      <CreateStoryModal
        open={createStoryOpen}
        onClose={() => setCreateStoryOpen(false)}
      />
      <PublishChoiceModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onChoose={handlePublishChoice}
      />
      <AdminCodeModal open={adminCodeOpen} onClose={() => setAdminCodeOpen(false)} />
      <CreatePostModal open={createPostOpen} onClose={() => setCreatePostOpen(false)} />
      <ModerationNoticeModal />

      <div className="toast-stack">
        {toasts.map((toast) => (
          <button
            key={toast.id}
            className={`toast ${toast.tone}`}
            onClick={() => dismissToast(toast.id)}
          >
            {toast.tone === "success" ? <Sparkles size={16} /> : <X size={16} />}
            <span>{toast.message}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
