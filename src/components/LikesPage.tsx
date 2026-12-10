"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Heart, MapPin, MessageCircle, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { Profile } from "@/lib/types";
import { useApp } from "./AppProvider";
import { Avatar, EmptyState, Spinner, VerifiedBadge } from "./ui";

export function LikesPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { user, conversations, notify, openAuth, openGate, selectChatTarget } = useApp();
  const [received, setReceived] = useState<Profile[]>([]);
  const [matchIds, setMatchIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"received" | "matches">("received");

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch("/api/profiles", { method: "POST" })
      .then((res) => res.json())
      .then((data) => {
        setReceived(data.profiles ?? []);
        setMatchIds(data.matchIds ?? []);
      })
      .finally(() => setLoading(false));
  }, [user]);

  async function likeBack(profile: Profile) {
    if (!user) return openAuth("signup");
    if (!user.hasSubscription) return openGate();

    try {
      const response = await fetch("/api/likes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toUserId: profile.id, isLike: true }),
      });
      const data = await response.json();
      if (response.status === 402 || data.requiresSubscription) {
        return openGate();
      }
      if (data.matched) {
        setMatchIds((curr) => [...curr, profile.id]);
        notify("C'est un Match ! Rendez-vous dans vos messages.");
      }
    } catch {
      notify(t("common.error"), "error");
    }
  }

  const matches = conversations.map((c) => c.profile);

  return (
    <div className="standard-page likes-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            <Heart size={13} /> {t("nav.likes")}
          </span>
          <h1>
            {t("nav.likes")}
            <span className="heading-dot">.</span>
          </h1>
          <p>Découvrez qui a craqué pour votre profil et retrouvez vos matchs.</p>
        </div>
        <div className="heading-stat">
          <strong>{received.length + matches.length}</strong>
          <span>connexions</span>
        </div>
      </div>

      <div className="page-tabs">
        <button
          className={tab === "received" ? "active" : ""}
          onClick={() => setTab("received")}
        >
          Ils vous ont aimé
          <span>{received.length}</span>
        </button>
        <button
          className={tab === "matches" ? "active" : ""}
          onClick={() => setTab("matches")}
        >
          Matchs confirmés
          <span>{matches.length}</span>
        </button>
      </div>

      {loading ? (
        <div className="center loading-block">
          <Spinner />
        </div>
      ) : !user ? (
        <EmptyState
          icon={<Heart size={28} />}
          title={t("auth.welcome")}
          text="Connectez-vous pour voir qui a aimé votre profil."
          action={
            <button className="button button-primary" onClick={() => openAuth("signup")}>
              {t("auth.signup")}
            </button>
          }
        />
      ) : tab === "matches" ? (
        matches.length ? (
          <div className="likes-grid">
            {matches.map((profile) => (
              <div className="like-card" key={profile.id}>
                <Link href={`/profile/${profile.id}`} className="like-card-photo">
                  <img
                    src={profile.photos[0] || profile.avatarUrl || ""}
                    alt={profile.name}
                  />
                  <span className="match-label">
                    <Sparkles size={12} /> MATCH
                  </span>
                </Link>
                <div className="like-card-info">
                  <div>
                    <Link href={`/profile/${profile.id}`}>
                      <h3>
                        {profile.name}, {profile.age} {profile.isVerified && <VerifiedBadge />}
                      </h3>
                    </Link>
                    <p>
                      <MapPin size={11} /> {profile.neighborhood || profile.city}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="round-arrow"
                    aria-label="Écrire"
                    onClick={() => {
                      selectChatTarget(profile);
                      router.push(`/messages?with=${encodeURIComponent(profile.id)}`);
                    }}
                  >
                    <MessageCircle size={19} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Sparkles size={28} />}
            title="Aucun match pour le moment"
            text="Continuez d'explorer le fil d'actualité pour faire de nouvelles rencontres."
            action={
              <Link href="/" className="button button-primary">
                {t("nav.discover")}
                <ArrowRight size={16} />
              </Link>
            }
          />
        )
      ) : received.length ? (
        <div className="likes-grid">
          {received.map((profile) => {
            const isMatched = matchIds.includes(profile.id);
            return (
              <div className="like-card" key={profile.id}>
                <Link href={`/profile/${profile.id}`} className="like-card-photo">
                  <img
                    src={profile.photos[0] || profile.avatarUrl || ""}
                    alt={profile.name}
                  />
                  <span className="glass-badge">
                    <Heart size={12} fill="currentColor" /> Coup de cœur
                  </span>
                </Link>
                <div className="like-card-info">
                  <div>
                    <Link href={`/profile/${profile.id}`}>
                      <h3>
                        {profile.name}, {profile.age}
                      </h3>
                    </Link>
                    <p>{profile.neighborhood || profile.profession}</p>
                  </div>
                  {isMatched ? (
                    <button
                      type="button"
                      className="button button-dark button-small"
                      onClick={() => {
                        selectChatTarget(profile);
                        router.push(`/messages?with=${encodeURIComponent(profile.id)}`);
                      }}
                    >
                      <MessageCircle size={16} /> Écrire
                    </button>
                  ) : (
                    <button
                      className="button button-primary button-small"
                      onClick={() => void likeBack(profile)}
                    >
                      <Heart size={16} /> Matcher
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={<Heart size={28} />}
          title="Pas encore de coups de cœur"
          text="Vos prochains coups de cœur apparaîtront ici dès que des membres likeront votre profil."
          action={
            <Link href="/" className="button button-primary">
              {t("nav.discover")}
              <ArrowRight size={16} />
            </Link>
          }
        />
      )}
    </div>
  );
}
