"use client";

import { useState, type FormEvent } from "react";
import {
  Heart,
  MapPin,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Phone,
  Send,
  Share2,
  Flag,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { Profile, ProfileComment } from "@/lib/types";
import { Avatar, VerifiedBadge } from "./ui";
import { ReportModal } from "./ReportModal";

export function InstagramPostCard({
  profile,
  onLike,
  onMessage,
  onCall,
  onView,
  onShare,
  onComment,
  onHidden,
}: {
  profile: Profile;
  onLike: () => void;
  onMessage: () => void;
  onCall: () => void;
  onView: () => void;
  onShare: () => void;
  onComment: (content: string) => Promise<ProfileComment | null>;
  onHidden?: () => void;
}) {
  const { t } = useI18n();
  const [doubleTapHeart, setDoubleTapHeart] = useState(false);
  const [lastTap, setLastTap] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [sendingComment, setSendingComment] = useState(false);

  function handlePhotoTap() {
    const now = Date.now();
    if (now - lastTap < 300) {
      if (!profile.isLiked) onLike();
      setDoubleTapHeart(true);
      setTimeout(() => setDoubleTapHeart(false), 900);
    }
    setLastTap(now);
  }

  async function submitComment(event: FormEvent) {
    event.preventDefault();
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const created = await onComment(commentText.trim());
      if (created) {
        setCommentText("");
        setShowComments(true);
      }
    } finally {
      setSendingComment(false);
    }
  }

  const mainPhoto = profile.photos[0] || profile.avatarUrl || null;
  const comments = profile.comments ?? [];

  return (
    <article className="ig-post-card">
      {/* 1. En-tête du post */}
      <div className="ig-post-header">
        <div className="ig-post-user" onClick={onView}>
          <div className="ig-story-avatar-ring">
            <Avatar
              src={profile.avatarUrl}
              name={profile.name}
              size={40}
              online={profile.isOnline}
            />
          </div>
          <div className="ig-post-user-info">
            <div className="ig-post-user-title">
              <strong>{profile.username || profile.name.split(" ")[0]}</strong>
              {profile.isVerified && <VerifiedBadge />}
            </div>
            <div className="ig-post-subtitle">
              <MapPin size={11} />
              <span>
                {profile.neighborhood ? `${profile.neighborhood} · ` : ""}
                {profile.lastActiveText || profile.city}
              </span>
            </div>
          </div>
        </div>

        <button
          className="icon-button ig-post-options"
          onClick={() => setReportOpen(true)}
          aria-label="Signaler ce compte"
          title="Signaler ce compte / masquer"
        >
          <Flag size={17} />
        </button>
      </div>

      {/* 2. Photo consultable librement (double-tap -> like déclenche auth/paiement) */}
      <div className="ig-post-media" onClick={handlePhotoTap}>
        {mainPhoto ? (
          <img src={mainPhoto} alt={`${profile.name}`} loading="lazy" />
        ) : (
          <div className="ig-post-media-empty">
            <Avatar src={null} name={profile.name} size={72} />
            <span>Aucune photo publiée pour le moment</span>
          </div>
        )}

        {doubleTapHeart && (
          <div className="ig-double-tap-heart">
            <Heart size={80} fill="#ffffff" color="#ffffff" />
          </div>
        )}
      </div>

      {/* 3. Actions (Like, Commentaire, Message, Appel, Partage) */}
      <div className="ig-post-actions">
        <div className="ig-post-actions-left">
          <button
            className={`ig-action-icon-btn ${profile.isLiked ? "liked" : ""}`}
            onClick={onLike}
            aria-label="Aimer"
          >
            <Heart
              size={24}
              fill={profile.isLiked ? "#ff3040" : "none"}
              color={profile.isLiked ? "#ff3040" : "currentColor"}
            />
          </button>
          <button
            className="ig-action-icon-btn"
            onClick={() => setShowComments((v) => !v)}
            aria-label="Commenter"
          >
            <MessageSquare size={22} />
          </button>
          <button
            className="ig-action-icon-btn"
            onClick={onMessage}
            aria-label="Envoyer un message"
          >
            <MessageCircle size={23} />
          </button>
          <button
            className="ig-action-icon-btn"
            onClick={onCall}
            aria-label="Appel audio"
          >
            <Phone size={21} />
          </button>
        </div>

        <div className="ig-post-actions-right">
          <button className="ig-action-icon-btn" onClick={onShare} aria-label="Partager">
            <Share2 size={22} />
          </button>
        </div>
      </div>

      {/* 4. Compteur likes, bio & commentaires */}
      <div className="ig-post-content">
        <div className="ig-likes-line">
          <strong>
            {profile.likesCount ?? 0} {t("feed.people")}
          </strong>
        </div>

        <div className="ig-caption-line">
          <strong onClick={onView}>{profile.username || profile.name}</strong>{" "}
          <span className="ig-caption-profession">({profile.profession})</span>{" "}
          <span className="ig-caption-bio">{profile.bio}</span>
        </div>

        {comments.length > 0 && (
          <button
            type="button"
            className="ig-view-comments-btn"
            onClick={() => setShowComments((v) => !v)}
          >
            {showComments
              ? "Masquer les commentaires"
              : `Voir les ${comments.length} commentaire${comments.length > 1 ? "s" : ""}`}
          </button>
        )}

        {showComments && (
          <div className="ig-comments-list">
            {comments.map((c) => (
              <div key={c.id} className="ig-comment-item">
                <strong>@{c.authorUsername}</strong> <span>{c.content}</span>
              </div>
            ))}
          </div>
        )}

        <form className="ig-comment-composer" onSubmit={submitComment}>
          <input
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Ajouter un commentaire…"
            maxLength={400}
          />
          {commentText.trim() && (
            <button type="submit" disabled={sendingComment} aria-label="Publier">
              <Send size={15} />
            </button>
          )}
        </form>

        <div className="ig-post-time">
          <small>{profile.isOnline ? "En ligne actuellement" : profile.lastActiveText || "Actif récemment"}</small>
        </div>
      </div>

      <ReportModal
        open={reportOpen}
        target={{ id: profile.id, name: profile.name, username: profile.username }}
        onClose={() => setReportOpen(false)}
        onHidden={onHidden}
      />
    </article>
  );
}