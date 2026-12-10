"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Heart,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { LOCKED_COUNTRY_CODE, countryName } from "@/lib/countries";
import { useI18n } from "@/lib/i18n";
import type { Profile, ProfileComment, StoryItem } from "@/lib/types";
import { useApp } from "./AppProvider";
import { Avatar, EmptyState, Spinner, VerifiedBadge } from "./ui";
import { InstagramPostCard } from "./ProfileCard";
import { AudioCallModal } from "./AudioCallModal";
import { CreateStoryModal } from "./CreateStoryModal";
import { InstallAppButton } from "./pwa/PwaInstall";

export function FeedPage() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const {
    user,
    feed,
    notify,
    openAuth,
    openGate,
    openStoryViewer,
    selectChatTarget,
  } = useApp();

  const [profiles, setProfiles] = useState<Profile[]>(feed.profiles);
  const [stories, setStories] = useState<StoryItem[]>(feed.stories);
  const [search, setSearch] = useState("");
  const [age, setAge] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [gender, setGender] = useState<"all" | "male" | "female">("all");
  const [hasMore, setHasMore] = useState(feed.hasMore);
  const [loading, setLoading] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [callPeer, setCallPeer] = useState<Profile | null>(null);
  const [matchModalProfile, setMatchModalProfile] = useState<Profile | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<Profile | null>(null);

  const sentinel = useRef<HTMLDivElement>(null);
  const activeCountry = LOCKED_COUNTRY_CODE;

  useEffect(() => {
    setProfiles(feed.profiles);
    setStories(feed.stories);
    setHasMore(feed.hasMore);
  }, [feed]);

  const loadFeed = useCallback(
    async (reset = false) => {
      setLoading(true);
      try {
        const offset = reset ? 0 : profiles.length;
        const params = new URLSearchParams({
          search,
          age,
          gender,
          neighborhood,
          country: activeCountry,
          offset: String(offset),
        });

        const response = await fetch(`/api/profiles?${params}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);

        setProfiles((curr) =>
          reset
            ? data.profiles
            : [
                ...curr,
                ...data.profiles.filter(
                  (p: Profile) => !curr.some((item) => item.id === p.id),
                ),
              ],
        );
        if (data.stories) setStories(data.stories);
        setHasMore(data.hasMore);
      } catch {
        notify(t("common.error"), "error");
      } finally {
        setLoading(false);
      }
    },
    [activeCountry, search, age, gender, neighborhood, profiles.length, notify, t],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadFeed(true);
    }, 260);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, age, gender, neighborhood, activeCountry, user?.id]);

  useEffect(() => {
    if (!sentinel.current || !hasMore || loading) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) void loadFeed();
      },
      { rootMargin: "350px" },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, loading, loadFeed]);

  // Garde d'interaction membre : visite libre -> connexion/inscription Gmail ou Email -> paiement mensuel
  function ensureMemberReady(): boolean {
    if (!user) {
      openAuth("signup");
      notify("Connectez-vous pour continuer.");
      return false;
    }
    if (!user.hasSubscription) {
      openGate();
      return false;
    }
    return true;
  }

  async function handleLike(profile: Profile) {
    if (!ensureMemberReady()) return;

    const nextLike = !profile.isLiked;
    setProfiles((curr) =>
      curr.map((p) =>
        p.id === profile.id
          ? {
              ...p,
              isLiked: nextLike,
              likesCount: Math.max(0, (p.likesCount ?? 0) + (nextLike ? 1 : -1)),
            }
          : p,
      ),
    );

    try {
      const response = await fetch("/api/likes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toUserId: profile.id, isLike: nextLike }),
      });
      const data = await response.json();
      if (response.status === 402 || data.requiresSubscription) {
        openGate();
        return;
      }
      if (!response.ok) throw new Error(data.error);

      if (data.matched) {
        setMatchModalProfile(profile);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), "error");
    }
  }

  async function handleComment(profile: Profile, content: string): Promise<ProfileComment | null> {
    if (!ensureMemberReady()) return null;

    try {
      const response = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: profile.id, content }),
      });
      const data = await response.json();
      if (response.status === 402 || data.requiresSubscription) {
        openGate();
        return null;
      }
      if (!response.ok) throw new Error(data.error);

      const created = data.comment as ProfileComment;
      setProfiles((curr) =>
        curr.map((p) =>
          p.id === profile.id ? { ...p, comments: [...(p.comments ?? []), created] } : p,
        ),
      );
      notify("Commentaire publié !");
      return created;
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), "error");
      return null;
    }
  }

  function handleMessage(profile: Profile) {
    selectChatTarget(profile);
    router.push(`/messages?with=${encodeURIComponent(profile.id)}`);
  }

  function handleCall(profile: Profile) {
    if (!ensureMemberReady()) return;
    setCallPeer(profile);
  }

  async function handleShare(profile: Profile) {
    const url = `${window.location.origin}/?ref=${profile.username || profile.id}`;
    await navigator.clipboard.writeText(url);
    notify("Lien du profil copié dans le presse-papier !");
  }

  return (
    <div className="feed-container">
      {/* 1. Barre de Stories (consultable librement) */}
      <section className="ig-stories-bar" aria-label="Stories">
        <div className="ig-stories-scroll">
          <div
            className="ig-story-circle-item your-story"
            onClick={() => {
              if (!ensureMemberReady()) return;
              setCreateStoryOpen(true);
            }}
          >
            <div className="ig-story-avatar-wrapper">
              <Avatar
                src={user?.avatarUrl ?? null}
                name={user?.name ?? "Moi"}
                size={66}
              />
              <span className="ig-story-add-badge">
                <Plus size={16} strokeWidth={3} />
              </span>
            </div>
            <span className="ig-story-label">{t("stories.yourStory")}</span>
          </div>

          {stories.map((story, index) => (
            <div
              key={story.id}
              className="ig-story-circle-item gradient-ring"
              onClick={() => openStoryViewer(index)}
            >
              <div className="ig-story-avatar-wrapper">
                <Avatar src={story.avatarUrl} name={story.name} size={66} />
              </div>
              <span className="ig-story-label">
                {story.username || story.name.split(" ")[0]}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Recherche & filtres précis */}
      <section className="ig-search-filter-section">
        <div className="ig-search-row">
          <div className="ig-search-field">
            <Search size={18} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("feed.searchPlaceholder")}
            />
            {search && (
              <button className="clear-search" onClick={() => setSearch("")}>
                <X size={15} />
              </button>
            )}
          </div>

          <button
            className={`ig-filter-toggle-btn ${filtersOpen ? "active" : ""}`}
            onClick={() => setFiltersOpen(!filtersOpen)}
            title={t("feed.filters")}
          >
            <SlidersHorizontal size={18} />
            <span>{t("feed.filters")}</span>
          </button>
        </div>

        {filtersOpen && (
          <div className="ig-filter-expand-panel">
            <div className="filter-group">
              <span className="filter-label">{t("auth.country")}</span>
              <div className="locked-country-box">
                <MapPin size={14} />
                <span>{countryName(LOCKED_COUNTRY_CODE, locale)}</span>
              </div>
            </div>

            <div className="filter-group">
              <span className="filter-label">{t("auth.gender")}</span>
              <div className="ig-pill-group">
                <button
                  className={`ig-pill ${gender === "all" ? "selected" : ""}`}
                  onClick={() => setGender("all")}
                >
                  {t("common.all")}
                </button>
                <button
                  className={`ig-pill ${gender === "female" ? "selected" : ""}`}
                  onClick={() => setGender("female")}
                >
                  {t("auth.female")}
                </button>
                <button
                  className={`ig-pill ${gender === "male" ? "selected" : ""}`}
                  onClick={() => setGender("male")}
                >
                  {t("auth.male")}
                </button>
              </div>
            </div>

            <div className="filter-group">
              <span className="filter-label">{t("feed.exactAge")}</span>
              <div className="ig-age-input-box">
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="Ex. 24"
                />
                <span>ans</span>
              </div>
            </div>

            <div className="filter-group">
              <span className="filter-label">{t("feed.neighborhood")}</span>
              <div className="ig-neighborhood-input-box">
                <MapPin size={14} />
                <input
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Ex. Somgandé, Ouaga 2000"
                />
              </div>
            </div>

            <div className="filter-reset-action">
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setSearch("");
                  setAge("");
                  setNeighborhood("");
                  setGender("all");
                }}
              >
                {t("feed.reset")}
              </button>
            </div>
          </div>
        )}

        <div className="ig-feed-meta-bar">
          <span>
            <i className="status-live-dot" /> {profiles.length} {t("feed.results")} ·{" "}
            {countryName(activeCountry, locale)}
          </span>
          <span className="country-lock-tag">
            <ShieldCheck size={13} /> {t("feed.countryOnly")}
          </span>
        </div>
      </section>

      {/* 3. Feed principal — consultation libre pour tous */}
      <section className="ig-main-feed-column">
        {profiles.length > 0 ? (
          <div className="ig-posts-list">
            {profiles.map((profile) => (
              <InstagramPostCard
                key={profile.id}
                profile={profile}
                onLike={() => void handleLike(profile)}
                onMessage={() => handleMessage(profile)}
                onCall={() => handleCall(profile)}
                onView={() => router.push(`/profile/${encodeURIComponent(profile.id)}`)}
                onShare={() => void handleShare(profile)}
                onComment={(content) => handleComment(profile, content)}
                onHidden={() => setProfiles((curr) => curr.filter((item) => item.id !== profile.id))}
              />
            ))}
          </div>
        ) : search || age || neighborhood || gender !== "all" ? (
          <EmptyState
            icon={<Search size={32} />}
            title={t("feed.emptyTitle")}
            text={t("feed.emptyText")}
            action={
              <button
                className="button button-primary"
                onClick={() => {
                  setSearch("");
                  setAge("");
                  setNeighborhood("");
                  setGender("all");
                }}
              >
                {t("feed.reset")}
              </button>
            }
          />
        ) : !user ? (
          <div className="welcome-hero">
            <span className="welcome-eyebrow">KORA · RENCONTRES 18+</span>
            <h2>
              Une rencontre.
              <br />
              Une vraie histoire.
            </h2>
            <p>
              Parcourez librement les profils et photos de votre pays. Connectez-vous via Gmail
              ou par e-mail dès que vous souhaitez liker, commenter ou envoyer un message.
            </p>
            <div className="welcome-actions">
              <button className="button button-primary" onClick={() => openAuth("signup")}>
                Créer mon compte
                <ArrowRight size={16} />
              </button>
              <button className="button button-outline" onClick={() => openAuth("login")}>
                Se connecter (Gmail / E-mail)
              </button>
              <InstallAppButton variant="hero" />
            </div>
            <div className="welcome-features">
              <div className="welcome-feature">
                <span>✦</span>
                <div>
                  <strong>Visite libre</strong>
                  <small>Consultez les photos et stories avant de vous abonner</small>
                </div>
              </div>
              <div className="welcome-feature">
                <span>♥</span>
                <div>
                  <strong>Likes & commentaires</strong>
                  <small>Activez votre pass mensuel (Wave / Orange Money)</small>
                </div>
              </div>
              <div className="welcome-feature">
                <span>🎙</span>
                <div>
                  <strong>Vocaux 2 min</strong>
                  <small>Messagerie intégrée et appels audio avec vos matchs</small>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="welcome-hero compact">
            <span className="welcome-eyebrow">BIENVENUE SUR KORA</span>
            <h2>Votre profil est prêt.</h2>
            <p>
              Aucun autre profil n&apos;est encore publié dans votre pays. Ajoutez vos photos,
              publiez votre première story et invitez vos amis pour lancer les rencontres.
            </p>
            <div className="welcome-actions">
              <Link className="button button-primary" href="/profile">
                Compléter mon profil
                <ArrowRight size={16} />
              </Link>
              <button
                className="button button-outline"
                onClick={() => {
                  if (!ensureMemberReady()) return;
                  setCreateStoryOpen(true);
                }}
              >
                Publier une story
              </button>
              <InstallAppButton variant="inline" />
            </div>
          </div>
        )}

        <div ref={sentinel} className="feed-sentinel">
          {loading && <Spinner />}
        </div>
      </section>

      <CreateStoryModal
        open={createStoryOpen}
        onClose={() => setCreateStoryOpen(false)}
      />

      {callPeer && (
        <AudioCallModal peer={callPeer} onClose={() => setCallPeer(null)} />
      )}

      {matchModalProfile && (
        <div className="modal-backdrop match-backdrop">
          <section className="match-modal">
            <button
              className="icon-button modal-close"
              onClick={() => setMatchModalProfile(null)}
            >
              <X size={20} />
            </button>
            <div className="match-spark">✨</div>
            <h2>C&apos;est un Match !</h2>
            <p>
              Vous et <strong>{matchModalProfile.name.split(" ")[0]}</strong> avez eu un coup de
              cœur réciproque.
            </p>
            <div className="match-avatars">
              <Avatar src={user?.avatarUrl} name={user?.name ?? "Vous"} size={90} />
              <span>
                <Heart size={26} fill="currentColor" />
              </span>
              <Avatar
                src={matchModalProfile.avatarUrl}
                name={matchModalProfile.name}
                size={90}
              />
            </div>
            <button
              className="button button-primary button-full"
              onClick={() => {
                const target = matchModalProfile;
                setMatchModalProfile(null);
                selectChatTarget(target);
                router.push(`/messages?with=${encodeURIComponent(target.id)}`);
              }}
            >
              Envoyer un message maintenant
              <ArrowRight size={17} />
            </button>
          </section>
        </div>
      )}

      {/* Détail photo/profil consultable librement */}
      {selectedDetail && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => e.target === e.currentTarget && setSelectedDetail(null)}
        >
          <section className="detail-modal">
            <button
              className="icon-button detail-close"
              onClick={() => setSelectedDetail(null)}
            >
              <X size={20} />
            </button>
            <div className="detail-photo">
              {selectedDetail.photos[0] || selectedDetail.avatarUrl ? (
                <img
                  src={selectedDetail.photos[0] || selectedDetail.avatarUrl || ""}
                  alt={selectedDetail.name}
                />
              ) : (
                <div className="detail-photo-empty">
                  <Avatar src={null} name={selectedDetail.name} size={72} />
                  <span>Aucune photo</span>
                </div>
              )}
            </div>
            <div className="detail-content">
              <h2>
                {selectedDetail.name}, {selectedDetail.age}
                {selectedDetail.isVerified && <VerifiedBadge />}
              </h2>
              <div className="detail-location">
                <MapPin size={14} />
                <span>
                  {selectedDetail.neighborhood ? `${selectedDetail.neighborhood}, ` : ""}
                  {selectedDetail.city} · {selectedDetail.lastActiveText}
                </span>
              </div>
              <p className="detail-profession">
                <strong>{selectedDetail.profession}</strong>
              </p>
              <h4>{t("profile.bio")}</h4>
              <p>{selectedDetail.bio}</p>

              <div className="detail-actions">
                <button
                  className="button button-outline"
                  onClick={() => {
                    void handleLike(selectedDetail);
                  }}
                >
                  <Heart
                    size={17}
                    fill={selectedDetail.isLiked ? "currentColor" : "none"}
                  />
                  {selectedDetail.isLiked ? "Coup de cœur envoyé" : "Aimer"}
                </button>
                <button
                  className="button button-primary"
                  onClick={() => {
                    setSelectedDetail(null);
                    handleMessage(selectedDetail);
                  }}
                >
                  Envoyer un message
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
