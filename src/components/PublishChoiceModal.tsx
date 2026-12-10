"use client";

import { useState } from "react";
import { Camera, X } from "lucide-react";

/**
 * Écran de choix style TikTok : la personne choisit ce qu'elle veut publier
 * AVANT que la connexion (Gmail / e-mail) ou l'abonnement ne soit demandée.
 */
export function PublishChoiceModal({
  open,
  onClose,
  onChoose,
}: {
  open: boolean;
  onClose: () => void;
  onChoose: (kind: "photo" | "story") => void;
}) {
  const [closing, setClosing] = useState(false);

  if (!open) return null;

  function close() {
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      onClose();
    }, 140);
  }

  return (
    <div className="modal-backdrop publish-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="publish-choice-modal" role="dialog" aria-modal="true" aria-label="Que voulez-vous publier ?">
        <button className="icon-button modal-close" onClick={close} aria-label="Fermer">
          <X size={20} />
        </button>

        <div className="publish-choice-head">
          <span className="publish-eyebrow">KORA · PUBLIER</span>
          <h2>Que voulez-vous publier ?</h2>
          <p>Choisissez le type de publication. Vous continuerez juste après.</p>
        </div>

        <div className="publish-choice-list">
          <button type="button" className="publish-choice-card" onClick={() => onChoose("photo")}>
            <span className="publish-choice-icon photo">
              <Camera size={26} />
            </span>
            <span className="publish-choice-copy">
              <strong>Publier une photo</strong>
              <span>Ajoutez une photo sur la grille de votre profil</span>
            </span>
            <span className="publish-choice-arrow">→</span>
          </button>

          <button type="button" className="publish-choice-card" onClick={() => onChoose("story")}>
            <span className="publish-choice-icon story">
              <Camera size={26} />
            </span>
            <span className="publish-choice-copy">
              <strong>Faire une Story</strong>
              <span>Visible 24 h par les membres du Burkina Faso</span>
            </span>
            <span className="publish-choice-arrow">→</span>
          </button>
        </div>

        <p className="publish-choice-note">
          La connexion (Gmail ou e-mail) est demandée uniquement si vous n&apos;êtes pas encore
          connecté(e).
        </p>
      </section>
    </div>
  );
}
