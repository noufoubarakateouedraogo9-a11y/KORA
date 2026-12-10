"use client";

import { BadgeCheck, LoaderCircle } from "lucide-react";

export function Logo({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  return (
    <span className={`brand ${light ? "brand-light" : ""}`}>
      <svg className="brand-mark" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M18 17C7 17 4 12 6 7c5-2 10 1 12 10Z" fill="currentColor" />
        <path d="M19 18c0-11 5-14 10-12 2 5-1 10-10 12Z" fill="currentColor" opacity=".86" />
        <path d="M18 19c11 0 14 5 12 10-5 2-10-1-12-10Z" fill="currentColor" opacity=".72" />
        <path d="M17 18c0 11-5 14-10 12-2-5 1-10 10-12Z" fill="currentColor" opacity=".58" />
      </svg>
      {!compact && <span>kora<span className="brand-dot">.</span></span>}
    </span>
  );
}

export function Avatar({ src, name, size = 44, online = false, className = "" }: {
  src?: string | null; name: string; size?: number; online?: boolean; className?: string;
}) {
  const initials = name.split(" ").map((part) => part[0]).slice(0, 2).join("");
  return (
    <span className={`avatar ${className}`} style={{ width: size, height: size }}>
      {src ? <img src={src} alt={name} /> : <span>{initials}</span>}
      {online && <i className="online-dot" />}
    </span>
  );
}

export function VerifiedBadge({ label }: { label?: string }) {
  return <span className="verified-badge" title={label ?? "Profil vérifié"}><BadgeCheck size={16} strokeWidth={2.4} /></span>;
}

export function Spinner({ size = 20 }: { size?: number }) {
  return <LoaderCircle size={size} className="animate-spin" aria-hidden="true" />;
}

export function EmptyState({ icon, title, text, action }: { icon: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function formatTime(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}
