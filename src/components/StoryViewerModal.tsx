"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, MapPin, Send, X } from "lucide-react";
import type { StoryItem } from "@/lib/types";
import { useApp } from "./AppProvider";
import { Avatar } from "./ui";

export function StoryViewerModal() {
  const {
    feed,
    activeStoryIndex,
    closeStoryViewer,
    openStoryViewer,
    user,
    notify,
    openAuth,
    openGate,
  } = useApp();

  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [liked, setLiked] = useState(false);
  const [sending, setSending] = useState(false);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stories = feed.stories;
  const currentIndex = activeStoryIndex ?? 0;
  const currentStory: StoryItem | undefined = stories[currentIndex];

  useEffect(() => {
    if (activeStoryIndex === null) return;
    setProgress(0);
    setLiked(false);
    setReplyText("");
  }, [activeStoryIndex]);

  useEffect(() => {
    if (activeStoryIndex === null || !currentStory || paused) {
      if (progressTimer.current) clearInterval(progressTimer.current);
      return;
    }

    const duration = 5000; // 5 secondes par story
    const step = 50;

    progressTimer.current = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (step / duration) * 100;
        if (next >= 100) {
          if (currentIndex < stories.length - 1) {
            openStoryViewer(currentIndex + 1);
            return 0;
          } else {
            closeStoryViewer();
            return 100;
          }
        }
        return next;
      });
    }, step);

    return () => {
      if (progressTimer.current) clearInterval(progressTimer.current);
    };
  }, [activeStoryIndex, currentStory, currentIndex, stories.length, paused, openStoryViewer, closeStoryViewer]);

  if (activeStoryIndex === null || !currentStory) return null;

  function goPrev() {
    if (currentIndex > 0) openStoryViewer(currentIndex - 1);
    else closeStoryViewer();
  }

  function goNext() {
    if (currentIndex < stories.length - 1) openStoryViewer(currentIndex + 1);
    else closeStoryViewer();
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!currentStory || !replyText.trim() || sending) return;
    if (!user) {
      closeStoryViewer();
      openAuth("signup");
      return;
    }
    if (!user.hasSubscription) {
      closeStoryViewer();
      openGate();
      return;
    }
    setSending(true);

    try {
      const response = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "text",
          peerId: currentStory.userId,
          content: `En réponse à votre story : "${replyText.trim()}"`,
        }),
      });
      const data = await response.json();
      if (response.status === 402 || data.requiresSubscription) {
        closeStoryViewer();
        openGate();
        return;
      }
      if (!response.ok) throw new Error(data.error);

      notify("Message envoyé à " + currentStory.name.split(" ")[0]);
      setReplyText("");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erreur d'envoi", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="story-viewer-backdrop" onKeyDown={(e) => e.key === "Escape" && closeStoryViewer()}>
      <div className="story-viewer-container">
        {/* Progress bars */}
        <div className="story-progress-bars">
          {stories.map((st, i) => (
            <div key={st.id} className="story-progress-track">
              <div
                className="story-progress-fill"
                style={{
                  width:
                    i < currentIndex ? "100%" : i === currentIndex ? `${progress}%` : "0%",
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="story-header">
          <div className="story-author">
            <Avatar
              src={currentStory.avatarUrl}
              name={currentStory.name}
              size={38}
              className="story-avatar-ring"
            />
            <div>
              <div className="story-author-name">
                <strong>{currentStory.name.split(" ")[0]}</strong>
                <span className="story-handle">@{currentStory.username}</span>
              </div>
              <small className="story-location">
                <MapPin size={11} /> {currentStory.neighborhood}
              </small>
            </div>
          </div>

          <button className="icon-button story-close" onClick={closeStoryViewer} title="Fermer">
            <X size={22} />
          </button>
        </div>

        {/* Story Photo */}
        <div
          className="story-media"
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        >
          <img src={currentStory.mediaUrl} alt={currentStory.caption || "Story"} />
          <div className="story-tap-left" onClick={goPrev} />
          <div className="story-tap-right" onClick={goNext} />

          {currentStory.caption && (
            <div className="story-caption-overlay">
              <p>{currentStory.caption}</p>
            </div>
          )}
        </div>

        {/* Navigation arrows */}
        {currentIndex > 0 && (
          <button className="story-nav prev" onClick={goPrev} aria-label="Story précédente">
            <ChevronLeft size={28} />
          </button>
        )}
        {currentIndex < stories.length - 1 && (
          <button className="story-nav next" onClick={goNext} aria-label="Story suivante">
            <ChevronRight size={28} />
          </button>
        )}

        {/* Footer Reply Bar */}
        {!currentStory.isSelf && (
          <div className="story-footer">
            <form onSubmit={sendReply} className="story-reply-form">
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Envoyer un message à ${currentStory.name.split(" ")[0]}…`}
              />
              {replyText.trim() && (
                <button type="submit" className="story-send-btn" disabled={sending}>
                  <Send size={16} />
                </button>
              )}
            </form>

            <button
              className={`story-like-btn ${liked ? "liked" : ""}`}
              onClick={() => {
                if (!user) {
                  closeStoryViewer();
                  openAuth("signup");
                  return;
                }
                if (!user.hasSubscription) {
                  closeStoryViewer();
                  openGate();
                  return;
                }
                setLiked(!liked);
                notify(liked ? "Réaction retirée" : "Coup de cœur envoyé ! ❤️");
              }}
              aria-label="Aimer la story"
            >
              <Heart size={24} fill={liked ? "currentColor" : "none"} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
