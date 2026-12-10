"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Conversation, CurrentUser, FeedResponse, Profile } from "@/lib/types";
import { initFirebaseAnalytics } from "@/lib/firebase";

type Bootstrap = {
  user: CurrentUser | null;
  conversations: Conversation[];
  feed: FeedResponse;
};

type Toast = { id: number; message: string; tone: "success" | "error" };

type AppContextValue = Bootstrap & {
  loading: boolean;
  publicCountry: string;
  setPublicCountry: (code: string) => void;
  theme: "dark" | "light";
  toggleTheme: () => void;
  authOpen: boolean;
  authMode: "login" | "signup";
  openAuth: (mode?: "login" | "signup") => void;
  closeAuth: () => void;
  gateOpen: boolean;
  openGate: () => void;
  closeGate: () => void;
  activeStoryIndex: number | null;
  openStoryViewer: (index: number) => void;
  closeStoryViewer: () => void;
  activeChatTarget: Profile | null;
  selectChatTarget: (profile: Profile | null) => void;
  refresh: (countryOverride?: string) => Promise<Bootstrap | null>;
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  notify: (message: string, tone?: "success" | "error") => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Bootstrap>({
    user: null,
    conversations: [],
    feed: { profiles: [], stories: [], hasMore: false, total: 0 },
  });
  const [publicCountry] = useState("BF");
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [gateOpen, setGateOpen] = useState(false);
  const [activeStoryIndex, setActiveStoryIndex] = useState<number | null>(null);
  const [activeChatTarget, setActiveChatTarget] = useState<Profile | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Firebase Analytics (Google) — initialisation paresseuse et sans effet de bord
  useEffect(() => {
    initFirebaseAnalytics();
  }, []);

  // Thème mémorisé
  useEffect(() => {
    const stored = localStorage.getItem("kora_theme") as "dark" | "light";
    const initial = stored || "dark";
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);

    localStorage.setItem("kora_public_country", "BF");

    // Enregistrement temps réel des entrées par lien ambassadeur (?ref=...)
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref) {
      localStorage.setItem("kora_ref", ref);
      void fetch("/api/referrals/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref }),
      }).catch(() => {});
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((curr) => {
      const next = curr === "dark" ? "light" : "dark";
      localStorage.setItem("kora_theme", next);
      document.documentElement.setAttribute("data-theme", next);
      return next;
    });
  }, []);

  const notify = useCallback((message: string, tone: "success" | "error" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, tone }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4200);
  }, []);

  const refresh = useCallback(
    async (countryOverride?: string): Promise<Bootstrap | null> => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12_000);
        const country = countryOverride || localStorage.getItem("kora_public_country") || "BF";
        const response = await fetch(`/api/bootstrap?country=${encodeURIComponent(country)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!response.ok) throw new Error("Bootstrap");
        const nextData: Bootstrap = await response.json();
        setData(nextData);
        return nextData;
      } catch {
        return null;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const setPublicCountry = useCallback(
    (_code: string) => {
      // Pays exclusivement verrouillé sur le Burkina Faso (BF)
      localStorage.setItem("kora_public_country", "BF");
      void refresh("BF");
    },
    [refresh],
  );

  useEffect(() => {
    void refresh().then((boot) => {
      // Lien d'invitation (?ref=...&signup=1) : ouvrir directement la création de compte.
      const params = new URLSearchParams(window.location.search);
      if (params.get("signup") === "1" && !boot?.user) {
        setAuthMode("signup");
        setAuthOpen(true);
      }
    });
    const guard = setTimeout(() => setLoading(false), 6_000);
    return () => clearTimeout(guard);
  }, [refresh]);

  useEffect(() => {
    const open = () => setAuthOpen(true);
    window.addEventListener("kora:auth", open);
    return () => window.removeEventListener("kora:auth", open);
  }, []);

  const openAuth = useCallback((mode: "login" | "signup" = "signup") => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  const value: AppContextValue = {
    ...data,
    loading,
    publicCountry,
    setPublicCountry,
    theme,
    toggleTheme,
    authOpen,
    authMode,
    openAuth,
    closeAuth: () => setAuthOpen(false),
    gateOpen,
    openGate: () => setGateOpen(true),
    closeGate: () => setGateOpen(false),
    activeStoryIndex,
    openStoryViewer: (index: number) => setActiveStoryIndex(index),
    closeStoryViewer: () => setActiveStoryIndex(null),
    activeChatTarget,
    selectChatTarget: (profile: Profile | null) => setActiveChatTarget(profile),
    refresh,
    setConversations: (update) =>
      setData((current) => ({
        ...current,
        conversations:
          typeof update === "function" ? update(current.conversations) : update,
      })),
    notify,
    toasts,
    dismissToast: (id) => setToasts((current) => current.filter((toast) => toast.id !== id)),
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used within AppProvider");
  return context;
}
