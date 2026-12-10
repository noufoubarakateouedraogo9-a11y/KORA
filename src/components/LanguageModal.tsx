"use client";

import { Check, Globe2, X } from "lucide-react";
import { ALLOWED_LANGUAGES, type SupportedLocale } from "@/lib/countries";
import { useI18n } from "@/lib/i18n";

export function LanguageModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locale, setLocale, t } = useI18n();

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        className="language-modal-clean"
        role="dialog"
        aria-modal="true"
        aria-label={t("lang.choose")}
      >
        <div className="language-modal-head">
          <div className="language-modal-title">
            <span className="language-modal-icon">
              <Globe2 size={20} />
            </span>
            <div>
              <h3>{t("lang.choose")}</h3>
              <p>7 langues disponibles</p>
            </div>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Fermer">
            <X size={20} />
          </button>
        </div>

        <div className="language-grid">
          {ALLOWED_LANGUAGES.map((lang) => {
            const selected = locale === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                className={`language-card ${selected ? "selected" : ""}`}
                onClick={() => {
                  setLocale(lang.code as SupportedLocale);
                  onClose();
                }}
              >
                <span className="language-card-flag" aria-hidden="true">
                  {lang.flag}
                </span>
                <span className="language-card-text">
                  <strong>{lang.name}</strong>
                  <small>{lang.nativeName}</small>
                </span>
                <span className="language-card-check" aria-hidden="true">
                  {selected ? <Check size={18} /> : null}
                </span>
              </button>
            );
          })}
        </div>

        <p className="language-modal-note">
          L&apos;arabe est affiché avec le sens de lecture de droite à gauche (RTL).
        </p>
      </section>
    </div>
  );
}
