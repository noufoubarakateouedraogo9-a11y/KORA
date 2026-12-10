"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Download, MoreVertical, Plus, Share, Smartphone, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

type BipEvent = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Platform = "ios" | "android" | "desktop" | "other";

type PwaContextValue = {
  mounted: boolean;
  installed: boolean;
  platform: Platform;
  canPrompt: boolean;
  openGuide: () => void;
  install: () => Promise<void>;
};

const PwaContext = createContext<PwaContextValue | null>(null);

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return "desktop";
  return "other";
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const media = window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches;
  const iOSStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return media || iOSStandalone;
}

/**
 * Fournit l'état d'installation PWA :
 * - enregistre le service worker (`/sw.js`) ;
 * - capture `beforeinstallprompt` (Android / Chrome / Edge) ;
 * - détecte iOS pour afficher le guide « Partager → Sur l'écran d'accueil » ;
 * - détecte le mode standalone pour masquer les boutons une fois installée.
 */
export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<Platform>("other");
  const [deferredPrompt, setDeferredPrompt] = useState<BipEvent | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    // Détection navigateur/standalone : uniquement possible après hydratation.
    /* eslint-disable react-hooks/set-state-in-effect */
    const standalone = detectStandalone();
    setMounted(true);
    setPlatform(detectPlatform());
    setInstalled(standalone);
    // Classe globale : masque le bouton même si la media query display-mode
    // n'est pas prise en charge (vieux Safari iOS en mode app web).
    document.documentElement.classList.toggle("pwa-installed", standalone);
    /* eslint-enable react-hooks/set-state-in-effect */

    // Enregistrement du Service Worker
    if ("serviceWorker" in navigator) {
      const register = () => {
        navigator.serviceWorker
          .register("/sw.js", { scope: "/" })
          .catch(() => {
            // Service worker indisponible (contexte non sécurisé, navigateur ancien…)
          });
      };
      if (document.readyState === "complete") register();
      else window.addEventListener("load", register, { once: true });
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BipEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setGuideOpen(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    // Suit un changement de mode d'affichage (installation / désinstallation)
    const media = window.matchMedia("(display-mode: standalone)");
    const onDisplayChange = () => {
      const value = detectStandalone();
      setInstalled(value);
      document.documentElement.classList.toggle("pwa-installed", value);
    };
    media.addEventListener?.("change", onDisplayChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener?.("change", onDisplayChange);
    };
  }, []);

  const install = useCallback(async () => {
    if (detectStandalone()) {
      setInstalled(true);
      return;
    }
    if (platform === "ios" || !deferredPrompt) {
      setGuideOpen(true);
      return;
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === "accepted") setInstalled(true);
    } catch {
      setGuideOpen(true);
    } finally {
      setDeferredPrompt(null);
    }
  }, [deferredPrompt, platform]);

  const value = useMemo<PwaContextValue>(
    () => ({
      mounted,
      installed,
      platform,
      canPrompt: Boolean(deferredPrompt),
      openGuide: () => setGuideOpen(true),
      install,
    }),
    [mounted, installed, platform, deferredPrompt, install],
  );

  return (
    <PwaContext.Provider value={value}>
      {children}
      {guideOpen && (
        <div
          className="modal-backdrop pwa-guide-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setGuideOpen(false)}
        >
          <section className="pwa-guide" role="dialog" aria-modal="true" aria-label={t("pwa.guideTitle")}>
            <button className="icon-button modal-close" onClick={() => setGuideOpen(false)} aria-label={t("common.close")}>
              <X size={20} />
            </button>

            <span className="pwa-guide-icon">
              <Smartphone size={24} />
            </span>
            <h2>{t("pwa.guideTitle")}</h2>
            <p className="pwa-guide-intro">{t("pwa.guideIntro")}</p>

            {platform === "ios" ? (
              <ol className="pwa-steps">
                <li>
                  <span className="pwa-step-icon"><Share size={17} /></span>
                  <div>
                    <strong>{t("pwa.iosStep1")}</strong>
                    <small>{t("pwa.iosStep1Hint")}</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-icon"><Plus size={17} /></span>
                  <div>
                    <strong>{t("pwa.iosStep2")}</strong>
                    <small>{t("pwa.iosStep2Hint")}</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-icon"><CheckBadge /></span>
                  <div>
                    <strong>{t("pwa.iosStep3")}</strong>
                    <small>{t("pwa.iosStep3Hint")}</small>
                  </div>
                </li>
              </ol>
            ) : (
              <ol className="pwa-steps">
                <li>
                  <span className="pwa-step-icon"><MoreVertical size={17} /></span>
                  <div>
                    <strong>{t("pwa.androidStep1")}</strong>
                    <small>{t("pwa.androidStep1Hint")}</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-icon"><Download size={17} /></span>
                  <div>
                    <strong>{t("pwa.androidStep2")}</strong>
                    <small>{t("pwa.androidStep2Hint")}</small>
                  </div>
                </li>
                <li>
                  <span className="pwa-step-icon"><CheckBadge /></span>
                  <div>
                    <strong>{t("pwa.iosStep3")}</strong>
                    <small>{t("pwa.iosStep3Hint")}</small>
                  </div>
                </li>
              </ol>
            )}

            <p className="pwa-guide-note">{t("pwa.guideNote")}</p>
            <button className="button button-primary button-full" onClick={() => setGuideOpen(false)}>
              {t("pwa.guideDone")}
            </button>
          </section>
        </div>
      )}
    </PwaContext.Provider>
  );
}

function CheckBadge() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="m20 6-11 11-5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function usePwa() {
  const context = useContext(PwaContext);
  if (!context) {
    return {
      mounted: false,
      installed: true,
      platform: "other" as Platform,
      canPrompt: false,
      openGuide: () => undefined,
      install: async () => undefined,
    } satisfies PwaContextValue;
  }
  return context;
}

/**
 * Bouton « Télécharger l'application ».
 * Masqué automatiquement lorsque l'application est déjà ouverte en mode installé.
 */
export function InstallAppButton({ variant = "topbar" }: { variant?: "topbar" | "hero" | "inline" }) {
  const { mounted, installed, install, platform } = usePwa();
  const { t } = useI18n();
  const [dragging, setDragging] = useState(false);

  // Avant hydratation ou si déjà installée (mode standalone) : aucun bouton.
  if (!mounted || installed) return null;

  // Toujours visible tant que l'application n'est pas installée, sur tous les appareils :
  // Android/Chrome déclenche l'invitation native, iOS et ordinateur affichent le guide.

  async function handleClick() {
    setDragging(true);
    try {
      await install();
    } finally {
      setDragging(false);
    }
  }

  if (variant === "hero") {
    return (
      <button type="button" className="button button-dark pwa-hero-btn" onClick={handleClick} disabled={dragging}>
        <Download size={16} />
        {t("pwa.installLong")}
      </button>
    );
  }

  if (variant === "inline") {
    return (
      <button type="button" className="button button-outline pwa-inline-btn" onClick={handleClick} disabled={dragging}>
        <Download size={16} />
        {t("pwa.installLong")}
      </button>
    );
  }

  return (
    <button
      type="button"
      className="pwa-install-btn"
      onClick={handleClick}
      disabled={dragging}
      title={t("pwa.installLong")}
      aria-label={t("pwa.installLong")}
    >
      <Download size={16} />
      <span>{t("pwa.install")}</span>
    </button>
  );
}
