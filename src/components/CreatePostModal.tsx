"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ImagePlus, Send, Trash2, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { Spinner } from "./ui";

/**
 * Publication d'une PHOTO uniquement sur la grille du profil.
 * La vidéo n'est plus autorisée dans l'espace de publication.
 */
export function CreatePostModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refresh, notify, openGate } = useApp();
  const [media, setMedia] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      notify("Format non supporté. Publiez une photo (JPG, PNG ou WebP).", "error");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      notify("L'image ne doit pas dépasser 12 Mo.", "error");
      return;
    }
    setMedia(file);
    setPreview(URL.createObjectURL(file));
  }

  function reset() {
    setMedia(null);
    setPreview(null);
    setCaption("");
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!media || uploading) return;
    if (!user) return;
    if (!user.hasSubscription) {
      openGate();
      return;
    }

    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", media);
      body.append("kind", "image");

      const uploadRes = await fetch("/api/uploads", { method: "POST", body });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "Envoi impossible");

      const postRes = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaUrl: uploadData.url, caption: caption.trim() }),
      });
      const postData = await postRes.json();
      if (!postRes.ok) throw new Error(postData.error || "Publication impossible");

      await refresh();
      notify("Photo publiée sur votre profil !");
      reset();
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Erreur de publication", "error");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="create-story-modal" role="dialog" aria-modal="true" aria-label="Publier une photo">
        <div className="create-story-head">
          <button className="icon-button" onClick={onClose} aria-label="Fermer">
            <X size={20} />
          </button>
          <h3>Publier une photo</h3>
          <button
            className="button button-primary button-small"
            onClick={publish}
            disabled={!media || uploading}
          >
            {uploading ? <Spinner size={15} /> : <Send size={15} />}
            Publier
          </button>
        </div>

        <div className="create-story-body">
          {preview ? (
            <div className="story-preview-area">
              <img src={preview} alt="Aperçu de la publication" />
              <button type="button" className="change-story-photo" onClick={() => fileRef.current?.click()}>
                <ImagePlus size={15} /> Changer
              </button>
            </div>
          ) : (
            <button type="button" className="story-dropzone" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={42} />
              <h4>Choisir une photo</h4>
              <p>Photo uniquement · JPG, PNG ou WebP · 12 Mo maximum</p>
            </button>
          )}

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={onFileChange}
          />

          <div className="story-caption-input">
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Ajoutez une légende (facultatif)…"
              maxLength={300}
            />
            {media && (
              <button type="button" className="icon-button" onClick={reset} aria-label="Retirer la photo">
                <Trash2 size={16} />
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
