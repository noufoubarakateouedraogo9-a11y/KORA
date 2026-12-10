"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Flag,
  Grid,
  Heart,
  MapPin,
  MessageCircle,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { countryName } from "@/lib/countries";
import { useI18n } from "@/lib/i18n";
import type { Profile } from "@/lib/types";
import { useApp } from "./AppProvider";
import { Avatar, EmptyState, Spinner, VerifiedBadge } from "./ui";
import { ProfilePage } from "./ProfilePage";
import { ReportModal } from "./ReportModal";

export function PublicProfilePage({ profileId }: { profileId: string }) {
  const router = useRouter();
  const { locale, t } = useI18n();
  const { user, openAuth, openGate, selectChatTarget, notify } = useApp();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<"grid" | "about">("grid");
  const [followersCount, setFollowersCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  /** La personne visitée me suit déjà → bouton « Suivre en retour ». */
  const [isFollowedBy, setIsFollowedBy] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [isLiked, setIsLiked] = useState(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  // Si l'utilisateur visite son propre profil, afficher directement sa page Profil complète
  const isOwnProfile = Boolean(user && user.id === profileId);

  useEffect(() => {
    if (isOwnProfile) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    fetch(`/api/profiles/${encodeURIComponent(profileId)}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          if (!cancelled) setNotFound(true);
          return;
        }
        const data = await res.json();
        if (!cancelled && data.profile) {
          const p = data.profile as Profile;
          setProfile(p);
          setFollowersCount(p.followersCount ?? 0);
          setIsFollowing(Boolean(p.isFollowing));
          setIsFollowedBy(Boolean(p.isFollowedBy));
          setIsLiked(Boolean(p.isLiked));
        }
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, isOwnProfile, user?.id]);

  // Harmonisation en temps réel : si l'autre personne s'abonne ou se désabonne
  // pendant que je consulte son profil, les boutons se mettent à jour tout seuls.
  useEffect(() => {
    if (isOwnProfile) return;

    const syncFollowState = () => {
      if (document.visibilityState === "hidden") return;
      fetch(`/api/profiles/${encodeURIComponent(profileId)}`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          const fresh = data?.profile as Profile | undefined;
          if (!fresh) return;
          setProfile((current) => (current ? { ...current, ...fresh } : current));
          setFollowersCount(fresh.followersCount ?? 0);
          setIsFollowing(Boolean(fresh.isFollowing));
          setIsFollowedBy(Boolean(fresh.isFollowedBy));
          setIsLiked(Boolean(fresh.isLiked));
        })
        .catch(() => {
          // Prochaine synchronisation : réseau indisponible.
        });
    };

    window.addEventListener("focus", syncFollowState);
    document.addEventListener("visibilitychange", syncFollowState);
    const timer = setInterval(syncFollowState, 30_000);
    return () => {
      window.removeEventListener("focus", syncFollowState);
      document.removeEventListener("visibilitychange", syncFollowState);
      clearInterval(timer);
    };
  }, [profileId, isOwnProfile]);

  if (isOwnProfile) {
    return <ProfilePage />;
  }

  if (loading) {
    return (
      <div className="standard-page">
        <div className="loading-block">
          <Spinner />
        </div>
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className="standard-page">
        <EmptyState
          icon={<UserCheck size={28} />}
          title="Profil introuvable"
          text="Ce profil n'existe pas ou n'est plus disponible."
          action={
            <button className="button button-primary" onClick={() => router.push("/")}>
              Retour à Pour toi
            </button>
          }
        />
      </div>
    );
  }

  async function handleToggleFollow() {
    if (!profile || followBusy) return;
    if (!user) {
      openAuth("login");
      notify("Connectez-vous pour continuer.");
      return;
    }

    const prevFollowing = isFollowing;
    const prevCount = followersCount;
    setIsFollowing(!prevFollowing);
    setFollowersCount(Math.max(0, prevCount + (prevFollowing ? -1 : 1)));
    setFollowBusy(true);

    try {
      const response = await fetch("/api/follows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: profile.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        setIsFollowing(prevFollowing);
        setFollowersCount(prevCount);
        notify(data.error || "Action impossible.", "error");
        return;
      }
      setIsFollowing(Boolean(data.isFollowing));
      if (typeof data.isFollowedBy === "boolean") setIsFollowedBy(data.isFollowedBy);
      setFollowersCount(typeof data.followersCount === "number" ? data.followersCount : prevCount);
      notify(
        data.isFollowing
          ? `Abonné(e) à ${profile.name.split(" ")[0]}.`
          : "Désabonnement effectué.",
      );
    } catch {
      setIsFollowing(prevFollowing);
      setFollowersCount(prevCount);
      notify("Erreur réseau.", "error");
    } finally {
      setFollowBusy(false);
    }
  }

  function handleWriteMessage() {
    if (!profile) return;
    // 1. Sélectionne cet utilisateur comme destinataire cible dans le contexte global
    selectChatTarget(profile);
    // 2. Bascule immédiatement vers l'onglet Messages (le même que dans la barre du bas)
    router.push(`/messages?with=${encodeURIComponent(profile.id)}`);
  }

  async function handleLike() {
    if (!profile) return;
    if (!user) {
      openAuth("login");
      notify("Connectez-vous pour continuer.");
      return;
    }
    if (!user.hasSubscription) {
      openGate();
      return;
    }
    const next = !isLiked;
    setIsLiked(next);
    try {
      const response = await fetch("/api/likes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toUserId: profile.id, isLike: next }),
      });
      const data = await response.json();
      if (response.status === 402 || data.requiresSubscription) {
        setIsLiked(!next);
        openGate();
        return;
      }
      if (!response.ok) throw new Error(data.error);
      if (data.matched) notify("C'est un Match !");
    } catch (err) {
      setIsLiked(!next);
      notify(err instanceof Error ? err.message : t("common.error"), "error");
    }
  }

  const publications = profile.photos ?? [];
  const publicationsCount = profile.publicationsCount ?? publications.length;

  return (
    <div className="ig-profile-wrapper public-profile-wrapper">
      <header className="ig-profile-topbar">
        <button
          type="button"
          className="icon-button"
          onClick={() => router.back()}
          aria-label="Retour"
          title="Retour"
        >
          <ArrowLeft size={22} />
        </button>

        <div className="ig-topbar-username">
          <h2>{profile.username || profile.name}</h2>
          {profile.isVerified && <VerifiedBadge />}
        </div>

        <div className="ig-topbar-right">
          <button
            type="button"
            className="icon-button"
            onClick={() => setReportOpen(true)}
            aria-label="Signaler ce compte"
            title="Signaler ce compte"
          >
            <Flag size={19} />
          </button>
        </div>
      </header>

      <section className="ig-profile-main">
        <div className="ig-header-row">
          <div className="ig-avatar-container">
            {profile.storyNote && (
              <div className="ig-story-note-bubble">
                <span>{profile.storyNote}</span>
                <i className="ig-bubble-triangle" />
              </div>
            )}
            <div className="ig-avatar-ring-wrap">
              <Avatar
                src={profile.avatarUrl ?? publications[0] ?? null}
                name={profile.name}
                size={86}
                online={profile.isOnline}
                className="ig-avatar-photo"
              />
            </div>
          </div>

          <div className="ig-stats-row">
            <div className="ig-stat-col">
              <strong>{publicationsCount}</strong>
              <span>{t("profile.publications")}</span>
            </div>
            <div className="ig-stat-col">
              <strong>{followersCount}</strong>
              <span>abonnés</span>
            </div>
          </div>
        </div>

        <div className="ig-bio-section">
          <h1 className="ig-profile-name">
            {profile.name}
            {Number.isFinite(profile.age) ? `, ${profile.age}` : ""}
            {profile.isVerified && <VerifiedBadge />}
          </h1>

          <div className="ig-handle-pill">
            <span>@{profile.username || "kora_membre"}</span>
          </div>

          <div className="ig-meta-line">
            <MapPin size={13} />
            <span>
              {profile.neighborhood ? `${profile.neighborhood}, ` : ""}
              {profile.city || countryName(profile.countryCode, locale)} ·{" "}
              {profile.isOnline ? "En ligne" : profile.lastActiveText || "Actif récemment"}
            </span>
          </div>

          {profile.profession && (
            <p className="ig-profession-line">
              <strong>{profile.profession}</strong>
            </p>
          )}

          <p className="ig-bio-text">{profile.bio || "Aucune description pour le moment."}</p>
        </div>

        {/* Boutons Instagram : S'abonner + Écrire + J'aime */}
        <div className="public-profile-actions">
          {/*
            États du bouton, synchronisés en temps réel :
            - abonné(e)  → « Abonné(e) »
            - elle me suit déjà et je ne la suis pas → « Suivre en retour »
            - ni l'un ni l'autre → « S'abonner »
          */}
          <button
            type="button"
            className={`button ${isFollowing ? "button-outline" : "button-primary"} public-follow-btn`}
            onClick={() => void handleToggleFollow()}
            disabled={followBusy}
            aria-label={isFollowing ? "Se désabonner" : isFollowedBy ? "Suivre en retour" : "S'abonner"}
          >
            {isFollowing ? (
              <>
                <UserCheck size={17} />
                <span>Abonné(e)</span>
              </>
            ) : isFollowedBy ? (
              <>
                <UserPlus size={17} />
                <span>Suivre en retour</span>
              </>
            ) : (
              <>
                <UserPlus size={17} />
                <span>S&apos;abonner</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="button button-outline public-write-btn"
            onClick={handleWriteMessage}
          >
            <MessageCircle size={17} />
            <span>Écrire</span>
          </button>

          <button
            type="button"
            className={`icon-button public-like-icon ${isLiked ? "liked" : ""}`}
            onClick={() => void handleLike()}
            aria-label="Aimer ce profil"
            title="Aimer ce profil"
          >
            <Heart
              size={20}
              fill={isLiked ? "#ff3040" : "none"}
              color={isLiked ? "#ff3040" : "currentColor"}
            />
          </button>
        </div>

        <div className="ig-tabs-bar">
          <button
            className={`ig-tab-btn ${tab === "grid" ? "active" : ""}`}
            onClick={() => setTab("grid")}
            aria-label={t("profile.tabPosts")}
          >
            <Grid size={22} />
          </button>
          <button
            className={`ig-tab-btn ${tab === "about" ? "active" : ""}`}
            onClick={() => setTab("about")}
            aria-label={t("profile.tabAbout")}
          >
            <UserCheck size={22} />
          </button>
        </div>

        {tab === "grid" && (
          <div className="ig-photo-grid">
            {publications.map((src, index) => (
              <div
                key={`${src}-${index}`}
                className="ig-grid-item"
                onClick={() => setSelectedPhotoIndex(index)}
              >
                <img src={src} alt={`Publication ${index + 1} de ${profile.name}`} loading="lazy" />
                <span className="ig-grid-corner-icon">
                  <Camera size={12} />
                </span>
              </div>
            ))}
            {!publications.length && (
              <div className="ig-grid-empty">
                <p>Aucune publication pour le moment.</p>
              </div>
            )}
          </div>
        )}

        {tab === "about" && (
          <div className="ig-tab-content ig-about-details">
            <div className="about-item">
              <span>Âge</span>
              <strong>{Number.isFinite(profile.age) ? `${profile.age} ans` : "—"}</strong>
            </div>
            <div className="about-item">
              <span>Profession</span>
              <strong>{profile.profession || "—"}</strong>
            </div>
            <div className="about-item">
              <span>Pays</span>
              <strong>{countryName(profile.countryCode, locale)}</strong>
            </div>
            <div className="about-item">
              <span>Quartier</span>
              <strong>{profile.neighborhood || "—"}</strong>
            </div>
          </div>
        )}
      </section>

      {selectedPhotoIndex !== null && publications[selectedPhotoIndex] && (
        <div className="modal-backdrop" onClick={() => setSelectedPhotoIndex(null)}>
          <div className="ig-lightbox-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="icon-button modal-close"
              onClick={() => setSelectedPhotoIndex(null)}
            >
              <X size={20} />
            </button>
            <img src={publications[selectedPhotoIndex]} alt="Aperçu publication" />
          </div>
        </div>
      )}

      <ReportModal
        open={reportOpen}
        target={{ id: profile.id, name: profile.name, username: profile.username }}
        onClose={() => setReportOpen(false)}
        onHidden={() => router.push("/")}
      />
    </div>
  );
}
