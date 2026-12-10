"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Camera,
  Grid,
  Heart,
  ImagePlus,
  LockKeyhole,
  MapPin,
  Moon,
  Plus,
  Settings,
  Share2,
  Sun,
  Trash2,
  LogIn,
  LogOut,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { LOCKED_COUNTRY_CODE, countryName } from "@/lib/countries";
import { useI18n } from "@/lib/i18n";
import { useApp } from "./AppProvider";
import { Avatar, Spinner, VerifiedBadge } from "./ui";
import { CreateStoryModal } from "./CreateStoryModal";

/**
 * Panneau de gauche de la page Profil (à la place de l'ancien bloc profil) :
 * 1. Se connecter (devient « Se déconnecter » une fois connecté)
 * 2. Paramètres
 * 3. Mode clair / Mode sombre
 */
function ProfileSideRail() {
  const { t } = useI18n();
  const router = useRouter();
  const { user, openAuth, theme, toggleTheme, refresh, notify } = useApp();
  const [leaving, setLeaving] = useState(false);

  async function logout() {
    setLeaving(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      await refresh();
      notify("Déconnexion réussie.");
      router.push("/");
    } finally {
      setLeaving(false);
    }
  }

  return (
    <aside className="profile-side-rail" aria-label="Actions du profil">
      {user ? (
        <button
          type="button"
          className="rail-action-btn"
          onClick={() => void logout()}
          disabled={leaving}
        >
          <LogOut size={18} />
          <span>{t("auth.logout")}</span>
        </button>
      ) : (
        <button
          type="button"
          className="rail-action-btn rail-login-btn"
          onClick={() => openAuth("login")}
        >
          <LogIn size={18} />
          <span>{t("auth.login")}</span>
        </button>
      )}

      <Link href="/settings" className="rail-action-btn">
        <Settings size={18} />
        <span>{t("nav.settings")}</span>
      </Link>

      <button
        type="button"
        className="rail-action-btn rail-theme-btn"
        onClick={toggleTheme}
        aria-pressed={theme === "light"}
      >
        {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        <span>{theme === "dark" ? t("theme.light") : t("theme.dark")}</span>
      </button>
    </aside>
  );
}

export function ProfilePage() {
  const { t, locale } = useI18n();
  const { user, refresh, notify, openAuth, openGate, theme, toggleTheme } = useApp();

  const [tab, setTab] = useState<"grid" | "likes" | "about">("grid");
  const [editMode, setEditMode] = useState(false);
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);

  const [form, setForm] = useState({
    name: "",
    username: "",
    countryCode: "BF",
    city: "",
    neighborhood: "",
    profession: "",
    bio: "",
    storyNote: "",
  });

  const [photos, setPhotos] = useState<(string | File)[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("edit") === "1") {
      setEditMode(true);
    }
  }, []);

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name,
        username: user.username,
        countryCode: LOCKED_COUNTRY_CODE,
        city: user.city,
        neighborhood: user.neighborhood,
        profession: user.profession,
        bio: user.bio,
        storyNote: user.storyNote || "",
      });
      setPreviews(user.photos.length ? user.photos : user.avatarUrl ? [user.avatarUrl] : []);
    }
  }, [user]);

  if (!user) {
    return (
      <div className="ig-profile-wrapper ig-profile-with-rail">
        <ProfileSideRail />

        <div className="profile-main-col">
          <section className="profile-guest-shell" aria-label={t("profile.title")}>
            <div className="profile-guest-head">
              <span className="profile-guest-avatar" aria-hidden="true">
                <UserRound size={40} strokeWidth={1.6} />
              </span>
              <div>
                <h1>{t("profile.title")}</h1>
                <p>Connectez-vous pour afficher votre profil, vos publications et vos stories.</p>
              </div>
            </div>
            <div className="profile-guest-grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <span key={index}>
                  <Camera size={18} />
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // Publication protégée : connexion puis abonnement, comme sur le bouton "Publier"
  function openStoryCreator() {
    if (!user) return openAuth("signup");
    if (!user.hasSubscription) return openGate();
    setCreateStoryOpen(true);
  }

  function choosePhotos(files: FileList | null) {
    if (!files) return;
    const selected = Array.from(files).slice(0, 9 - previews.length);
    if (
      selected.some(
        (file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type),
      )
    ) {
      return notify("Choisissez des images JPG, PNG ou WebP.", "error");
    }
    setPhotos((current) => [...current, ...selected]);
    setPreviews((current) => [...current, ...selected.map((file) => URL.createObjectURL(file))]);
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSaving(true);

    try {
      let urls: string[] = [];
      if (photos.length) {
        urls = await Promise.all(
          photos.map(async (photo) => {
            if (typeof photo !== "string") {
              const body = new FormData();
              body.append("file", photo);
              body.append("kind", "image");
              const response = await fetch("/api/uploads", { method: "POST", body });
              const data = await response.json();
              if (!response.ok) throw new Error(data.error);
              return data.url as string;
            }
            return photo;
          }),
        );
      } else {
        urls = previews;
      }

      const response = await fetch("/api/profiles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          avatarUrl: urls[0] ?? user?.avatarUrl ?? null,
          photos: urls,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error);

      await refresh();
      setPhotos([]);
      setEditMode(false);
      notify("Profil mis à jour avec succès !");
    } catch (error) {
      notify(error instanceof Error ? error.message : t("common.error"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function copyProfileLink() {
    const url = `${window.location.origin}/?ref=${user?.username || user?.id}`;
    await navigator.clipboard.writeText(url);
    notify(t("common.copied"));
  }

  // Chiffres réels depuis PostgreSQL : publications et abonnés
  const publicationsCount = Math.max(previews.length, user.publicationsCount ?? 0);
  const followersCount = user.followersCount ?? 0;

  return (
    <div className="ig-profile-wrapper ig-profile-with-rail">
      {/* Panneau de gauche : Se connecter / Se déconnecter · Paramètres · Mode clair/sombre */}
      <ProfileSideRail />

      <div className="profile-main-col">
      <header className="ig-profile-topbar">
        <button
          className="icon-button ig-topbar-action"
          onClick={openStoryCreator}
          title="Publier une story"
        >
          <Plus size={24} />
        </button>

        <div className="ig-topbar-username">
          <h2>{user.username || "profil"}</h2>
          <span className="ig-caret">⌄</span>
        </div>

        <div className="ig-topbar-right">
          <button
            className="icon-button"
            onClick={toggleTheme}
            title={theme === "dark" ? t("theme.light") : t("theme.dark")}
          >
            {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <Link
            href="/settings"
            className="icon-button"
            title={t("nav.settings")}
            aria-label={t("nav.settings")}
          >
            <Settings size={21} />
          </Link>
        </div>
      </header>

      <section className="ig-profile-main">
        <div className="ig-header-row">
          <div className="ig-avatar-container">
            {form.storyNote && (
              <div className="ig-story-note-bubble">
                <span>{form.storyNote}</span>
                <i className="ig-bubble-triangle" />
              </div>
            )}
            <div className="ig-avatar-ring-wrap" onClick={openStoryCreator}>
              <Avatar
                src={previews[0] ?? user.avatarUrl ?? null}
                name={user.name}
                size={86}
                className="ig-avatar-photo"
              />
              <button
                className="ig-avatar-plus-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  openStoryCreator();
                }}
                title="Publier une story"
              >
                <Plus size={14} strokeWidth={3} />
              </button>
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
            {user.name}
            {user.isVerified && <VerifiedBadge />}
          </h1>

          <div className="ig-handle-pill">
            <span>@{user.username || "kora_membre"}</span>
          </div>

          <div className="ig-meta-line">
            <MapPin size={13} />
            <span>
              {user.neighborhood ? `${user.neighborhood}, ` : ""}
              {user.city || countryName(user.countryCode, locale)} ({countryName(user.countryCode, locale)})
            </span>
          </div>

          {user.profession && (
            <p className="ig-profession-line">
              <strong>{user.profession}</strong>
            </p>
          )}

          <p className="ig-bio-text">{user.bio || "Aucune description pour le moment."}</p>
        </div>

        <div className="ig-action-buttons ig-action-buttons-profile">
          <button
            className={`ig-btn ${editMode ? "active" : ""}`}
            onClick={() => setEditMode(!editMode)}
          >
            {editMode ? t("common.cancel") : t("profile.edit")}
          </button>
          <button className="ig-btn" onClick={copyProfileLink}>
            <Share2 size={15} />
            {t("profile.share")}
          </button>
          <Link href="/settings" className="ig-btn ig-btn-settings">
            <Settings size={15} />
            <span>{t("nav.settings")}</span>
          </Link>
        </div>

        {editMode && (
          <form className="ig-edit-form" onSubmit={saveProfile}>
            <div className="ig-edit-form-header">
              <h3>{t("profile.edit")}</h3>
              <button
                type="button"
                className="icon-button"
                onClick={() => setEditMode(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="form-section">
              <span className="field-label">Photos du profil (9 max)</span>
              <div className="photo-gallery">
                {previews.map((src, idx) => (
                  <div key={idx} className="gallery-item">
                    <img src={src} alt={`Photo ${idx + 1}`} />
                    <button
                      type="button"
                      onClick={() => {
                        setPreviews((curr) => curr.filter((_, i) => i !== idx));
                        setPhotos((curr) => curr.filter((_, i) => i !== idx));
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {previews.length < 9 && (
                  <button
                    type="button"
                    className="add-photo"
                    onClick={() => fileRef.current?.click()}
                  >
                    <ImagePlus size={22} />
                    <span>Ajouter</span>
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                hidden
                onChange={(e) => choosePhotos(e.target.files)}
              />
              <p className="field-hint">
                <Camera size={13} /> {t("profile.photosOnly")}
              </p>
            </div>

            <div className="ig-form-fields">
              <label>
                <span className="field-label">{t("profile.name")}</span>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>

              <label>
                <span className="field-label">{t("profile.username")}</span>
                <input
                  className="input"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  required
                />
              </label>

              <label>
                <span className="field-label">{t("profile.neighborhood")}</span>
                <input
                  className="input"
                  value={form.neighborhood}
                  onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                  placeholder="Ex: Somgandé, Ouaga 2000"
                />
              </label>

              <label>
                <span className="field-label">{t("profile.profession")}</span>
                <input
                  className="input"
                  value={form.profession}
                  onChange={(e) => setForm({ ...form, profession: e.target.value })}
                  required
                />
              </label>

              <label>
                <span className="field-label">Bulle d&apos;humeur Story</span>
                <input
                  className="input"
                  value={form.storyNote}
                  onChange={(e) => setForm({ ...form, storyNote: e.target.value })}
                  placeholder="Ex: Par curiosité..."
                  maxLength={50}
                />
              </label>

              <label>
                <span className="field-label">{t("profile.bio")}</span>
                <textarea
                  className="input"
                  rows={4}
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                  required
                />
              </label>

              <div className="ig-locked-alert">
                <LockKeyhole size={16} />
                <span>
                  {t("profile.identityLocked")} Résidence verrouillée : Burkina Faso.
                </span>
              </div>

              <div className="ig-form-buttons">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setEditMode(false)}
                >
                  {t("common.cancel")}
                </button>
                <button type="submit" className="button button-primary" disabled={saving}>
                  {saving ? <Spinner size={16} /> : t("common.save")}
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="ig-tabs-bar">
          <button
            className={`ig-tab-btn ${tab === "grid" ? "active" : ""}`}
            onClick={() => setTab("grid")}
            aria-label={t("profile.tabPosts")}
          >
            <Grid size={22} />
          </button>
          <button
            className={`ig-tab-btn ${tab === "likes" ? "active" : ""}`}
            onClick={() => setTab("likes")}
            aria-label={t("profile.tabLikes")}
          >
            <Heart size={22} />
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
            {previews.map((src, index) => (
              <div
                key={index}
                className="ig-grid-item"
                onClick={() => setSelectedPhotoIndex(index)}
              >
                <img src={src} alt={`Publication ${index + 1}`} loading="lazy" />
                <span className="ig-grid-corner-icon">
                  <Camera size={12} />
                </span>
              </div>
            ))}
            {!previews.length && (
              <div className="ig-grid-empty">
                <p>Aucune photo publiée pour le moment.</p>
                <button type="button" className="button button-primary button-small" onClick={() => setEditMode(true)}>
                  Ajouter des photos
                </button>
              </div>
            )}
          </div>
        )}

        {tab === "likes" && (
          <div className="ig-tab-content">
            <p className="muted center">Vos coups de cœur et matchs confirmés.</p>
          </div>
        )}

        {tab === "about" && (
          <div className="ig-tab-content ig-about-details">
            <div className="about-item">
              <span>Date de naissance</span>
              <strong>{new Date(user.birthDate).toLocaleDateString(locale)} ({user.age} ans)</strong>
            </div>
            <div className="about-item">
              <span>Genre</span>
              <strong>{user.gender === "female" ? "Femme" : "Homme"} (verrouillé)</strong>
            </div>
            <div className="about-item">
              <span>Pays</span>
              <strong>{countryName(user.countryCode, locale)}</strong>
            </div>
            <div className="about-item">
              <span>Quartier</span>
              <strong>{user.neighborhood || "—"}</strong>
            </div>
          </div>
        )}
      </section>
      </div>

      {selectedPhotoIndex !== null && previews[selectedPhotoIndex] && (
        <div className="modal-backdrop" onClick={() => setSelectedPhotoIndex(null)}>
          <div className="ig-lightbox-modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="icon-button modal-close"
              onClick={() => setSelectedPhotoIndex(null)}
            >
              <X size={20} />
            </button>
            <img src={previews[selectedPhotoIndex]} alt="Aperçu publication" />
          </div>
        </div>
      )}

      <CreateStoryModal
        open={createStoryOpen}
        onClose={() => setCreateStoryOpen(false)}
      />
    </div>
  );
}
