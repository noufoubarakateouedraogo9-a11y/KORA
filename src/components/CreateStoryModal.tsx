"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, Send, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApp } from "./AppProvider";
import { Spinner } from "./ui";

export function CreateStoryModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { user, refresh, notify } = useApp();
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      notify("Format d'image non supporté (JPG, PNG ou WebP uniquement).", "error");
      return;
    }
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }

  async function publishStory(e: React.FormEvent) {
    e.preventDefault();
    if (!photo || uploading || !user) return;
    setUploading(true);

    try {
      // 1. Upload photo
      const body = new FormData();
      body.append("file", photo);
      body.append("kind", "image");

      const upRes = await fetch("/api/uploads", { method: "POST", body });
      const upData = await upRes.json();
      if (!upRes.ok) throw new Error(upData.error || "Erreur d'upload");

      // 2. Publish story in database for user's country
      const storyRes = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mediaUrl: upData.url,
          caption: caption.trim(),
        }),
      });

      const storyData = await storyRes.json();
      if (!storyRes.ok) throw new Error(storyData.error || "Erreur de publication");

      await refresh();
      notify(t("stories.published"));
      onClose();
      setPhoto(null);
      setPreview(null);
      setCaption("");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("common.error"), "error");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <section
        className="create-story-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t("stories.newStory")}
      >
        <div className="create-story-head">
          <button className="icon-button" onClick={onClose}>
            <X size={20} />
          </button>
          <h3>{t("stories.newStory")}</h3>
          <button
            className="button button-primary button-small"
            onClick={publishStory}
            disabled={!photo || uploading}
          >
            {uploading ? <Spinner size={16} /> : t("stories.publish")}
          </button>
        </div>

        <div className="create-story-body">
          {preview ? (
            <div className="story-preview-area">
              <img src={preview} alt="Aperçu Story" />
              <button
                type="button"
                className="change-story-photo"
                onClick={() => fileInputRef.current?.click()}
              >
                <Camera size={16} /> Changer
              </button>
            </div>
          ) : (
            <div
              className="story-dropzone"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={44} />
              <h4>{t("stories.addStory")}</h4>
              <p>Sélectionnez une photo depuis votre galerie</p>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={onFileChange}
          />

          <div className="story-caption-input">
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={t("stories.captionPlaceholder")}
              maxLength={200}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
