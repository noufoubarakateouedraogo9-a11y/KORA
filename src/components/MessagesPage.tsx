"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ImagePlus,
  MessageCircle,
  Mic,
  Phone,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { ChatMessage, Conversation, Profile } from "@/lib/types";
import { useApp } from "./AppProvider";
import { AudioCallModal } from "./AudioCallModal";
import { Avatar, EmptyState, Spinner, VerifiedBadge, formatTime } from "./ui";
import { VoiceMessage } from "./VoiceMessage";

type IncomingCall = {
  id: string;
  callerId: string;
  calleeId: string;
  status: string;
  offer: string | null;
  answer: string | null;
};
type DmTab = "all" | "primary" | "general" | "requests";

export function MessagesPage() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const {
    user,
    conversations,
    setConversations,
    activeChatTarget,
    selectChatTarget,
    notify,
    openAuth,
    openGate,
  } = useApp();

  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<DmTab>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [directPeer, setDirectPeer] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voicePreview, setVoicePreview] = useState<{
    url: string;
    blob: Blob;
    duration: number;
  } | null>(null);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [callPeer, setCallPeer] = useState<Profile | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [mobileChat, setMobileChat] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordSecondsRef = useRef(0);
  const chunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);

  const withParam = searchParams.get("with");

  // S'assure qu'un destinataire cible figure dans la liste des conversations (nouvelle conversation si absente)
  const ensureConversationEntry = useCallback(
    (peer: Profile) => {
      setConversations((current) => {
        if (current.some((item) => item.profile.id === peer.id)) return current;
        const fresh: Conversation = {
          profile: peer,
          lastMessage: "Nouvelle conversation",
          lastMessageType: "text",
          lastMessageAt: new Date().toISOString(),
          unread: 0,
          matchId: `direct-${peer.id}`,
        };
        return [fresh, ...current];
      });
    },
    [setConversations],
  );

  // Sélection directe depuis le bouton "Écrire" (activeChatTarget ou ?with=<id>)
  useEffect(() => {
    const targetId = withParam || activeChatTarget?.id || null;
    if (!targetId) return;
    if (user && targetId === user.id) return;

    setSelectedId(targetId);
    setMobileChat(true);

    if (activeChatTarget && activeChatTarget.id === targetId) {
      setDirectPeer(activeChatTarget);
      ensureConversationEntry(activeChatTarget);
      return;
    }

    const existing = conversations.find((item) => item.profile.id === targetId)?.profile;
    if (existing) {
      setDirectPeer(existing);
      return;
    }

    // Rechargement direct sur /messages?with=<id> : récupérer le profil cible proprement sans erreur console
    let cancelled = false;
    fetch(`/api/profiles/${encodeURIComponent(targetId)}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.profile) {
          const loaded = data.profile as Profile;
          setDirectPeer(loaded);
          selectChatTarget(loaded);
          ensureConversationEntry(loaded);
        }
      })
      .catch(() => {
        // Silencieux : aucun crash console
      });

    return () => {
      cancelled = true;
    };
  }, [withParam, activeChatTarget, conversations, user, ensureConversationEntry, selectChatTarget]);

  const selected: Profile | null =
    conversations.find((item) => item.profile.id === selectedId)?.profile ??
    (directPeer && directPeer.id === selectedId ? directPeer : null) ??
    (activeChatTarget && activeChatTarget.id === selectedId ? activeChatTarget : null);

  // Appels entrants (uniquement si connecté)
  useEffect(() => {
    if (!user) return;
    const checkIncoming = async () => {
      if (callPeer || incomingCall) return;
      try {
        const response = await fetch("/api/calls");
        if (!response.ok) return;
        const data = await response.json();
        if (data.call?.status === "ringing") {
          const caller = conversations.find((item) => item.profile.id === data.call.callerId)?.profile;
          if (caller) {
            setCallPeer(caller);
            setIncomingCall(data.call);
          }
        }
      } catch {
        /* silencieux */
      }
    };
    const timer = setInterval(checkIncoming, 3500);
    void checkIncoming();
    return () => clearInterval(timer);
  }, [user, conversations, callPeer, incomingCall]);

  const loadMessages = useCallback(
    async (peerId: string) => {
      if (!user) return;
      try {
        const response = await fetch(`/api/messages?peerId=${encodeURIComponent(peerId)}`, {
          cache: "no-store",
        });
        if (!response.ok) return;
        const data = await response.json();
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
        if (data.peer) {
          const loaded = data.peer as Profile;
          setDirectPeer(loaded);
          ensureConversationEntry(loaded);
        }
      } catch {
        // Silencieux en cas de coupure réseau temporaire
      }
    },
    [user, ensureConversationEntry],
  );

  useEffect(() => {
    if (!selectedId || !user) return;
    setMessages([]);
    void loadMessages(selectedId);

    const stream = new EventSource(`/api/messages/stream?peerId=${encodeURIComponent(selectedId)}`);
    stream.onmessage = (event) => {
      try {
        const incoming = JSON.parse(event.data) as ChatMessage[];
        setMessages((current) => {
          const map = new Map(current.map((item) => [item.id, item]));
          incoming.forEach((item) => map.set(item.id, item));
          return [...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        });
      } catch {
        /* heartbeat */
      }
    };
    stream.onerror = () => {
      // Évite les erreurs répétitives si le flux est fermé lors d'une navigation
    };
    return () => stream.close();
  }, [selectedId, user, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, voicePreview, photo]);

  useEffect(
    () => () => {
      if (recordTimer.current) clearInterval(recordTimer.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  async function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    if (recordTimer.current) clearInterval(recordTimer.current);
    setRecording(false);
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const duration = Math.max(1, Math.min(120, recordSecondsRef.current));
        setVoicePreview({ url: URL.createObjectURL(blob), blob, duration });
        stream.getTracks().forEach((track) => track.stop());
      };
      recordSecondsRef.current = 0;
      recorder.start(250);
      setRecordSeconds(0);
      setVoicePreview(null);
      setRecording(true);
      recordTimer.current = setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
        if (recordSecondsRef.current >= 120) void stopRecording();
      }, 1000);
    } catch {
      notify("Autorisez l’accès au microphone pour enregistrer.", "error");
    }
  }

  async function upload(file: Blob, kind: "image" | "voice", duration?: number) {
    const body = new FormData();
    body.append(
      "file",
      file,
      kind === "voice" ? "voice.webm" : file instanceof File ? file.name : "photo.jpg",
    );
    body.append("kind", kind);
    if (duration) body.append("duration", String(duration));
    const response = await fetch("/api/uploads", { method: "POST", body });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data.url as string;
  }

  async function sendMessage(event?: FormEvent, forcedType?: "voice" | "image") {
    event?.preventDefault();
    if (!selected || sending) return;
    if (!user) {
      openAuth("login");
      notify("Connectez-vous pour continuer.");
      return;
    }

    const type: "text" | "voice" | "image" =
      forcedType ?? (voicePreview ? "voice" : photo ? "image" : "text");
    if (type === "text" && !draft.trim()) return;
    setSending(true);
    try {
      let payload: Record<string, unknown> = { type, peerId: selected.id };
      if (type === "voice" && voicePreview) {
        payload = {
          ...payload,
          mediaUrl: await upload(voicePreview.blob, "voice", voicePreview.duration),
          duration: voicePreview.duration,
        };
      } else if (type === "image" && photo) {
        payload = {
          ...payload,
          mediaUrl: await upload(photo.file, "image"),
          content: draft.trim(),
        };
      } else {
        payload = { ...payload, content: draft.trim() };
      }

      const response = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (response.status === 402 || data.requiresSubscription) {
        openGate();
        return;
      }
      if (!response.ok) throw new Error(data.error);

      setMessages((current) => [
        ...current.filter((item) => item.id !== data.message.id),
        data.message,
      ]);
      const sentContent = draft.trim();
      setDraft("");
      setVoicePreview(null);
      setPhoto(null);

      setConversations((current) => {
        const previewText =
          type === "voice"
            ? t("messages.voice")
            : type === "image"
              ? t("messages.photo")
              : sentContent;
        const exists = current.some((item) => item.profile.id === selected.id);
        if (!exists) {
          return [
            {
              profile: selected,
              lastMessage: previewText,
              lastMessageType: type,
              lastMessageAt: data.message.createdAt,
              unread: 0,
              matchId: `direct-${selected.id}`,
            },
            ...current,
          ];
        }
        return current
          .map((item) =>
            item.profile.id === selected.id
              ? {
                  ...item,
                  lastMessage: previewText,
                  lastMessageType: type,
                  lastMessageAt: data.message.createdAt,
                }
              : item,
          )
          .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : t("common.error"), "error");
    } finally {
      setSending(false);
    }
  }

  // Si visiteur non connecté ET aucun destinataire ciblé
  if (!user && !selected) {
    return (
      <div className="standard-page">
        <div className="page-heading">
          <h1>{t("messages.title")}</h1>
        </div>
        <EmptyState
          icon={<MessageCircle size={28} />}
          title={t("auth.welcome")}
          text={t("auth.signupSubtitle")}
          action={
            <button className="button button-primary" onClick={() => openAuth("login")}>
              {t("auth.login")}
            </button>
          }
        />
      </div>
    );
  }

  const primaryCount = conversations.filter((c) => c.unread > 0).length;
  const generalCount = conversations.filter((c) => c.unread === 0).length;

  const filtered = conversations.filter((item) => {
    const matchQuery =
      item.profile.name.toLowerCase().includes(query.toLowerCase()) ||
      (item.profile.username || "").toLowerCase().includes(query.toLowerCase());
    if (!matchQuery) return false;
    if (tab === "primary") return item.unread > 0;
    if (tab === "general") return item.unread === 0;
    if (tab === "requests") return false;
    return true;
  });

  const tabs: { key: DmTab; label: string; count?: number }[] = [
    { key: "all", label: "Tous", count: conversations.length },
    { key: "primary", label: "Principal", count: primaryCount },
    { key: "general", label: "Général", count: generalCount },
    { key: "requests", label: "Demandes" },
  ];

  return (
    <div className="standard-page messages-page">
      <div className="page-heading messages-heading">
        <div>
          <span className="eyebrow">
            <MessageCircle size={13} /> MESSAGERIE
          </span>
          <h1>
            {t("messages.title")}
            <span className="heading-dot">.</span>
          </h1>
          <p>Discutez et envoyez vos vocaux (2 min max) directement ici.</p>
        </div>
        <span className="secure-chat">
          <span /> Temps réel
        </span>
      </div>

      <div className="ig-dm-tabs" role="tablist" aria-label="Filtres de messages">
        {tabs.map((item) => (
          <button
            key={item.key}
            role="tab"
            aria-selected={tab === item.key}
            className={`ig-dm-tab ${tab === item.key ? "active" : ""}`}
            onClick={() => setTab(item.key)}
          >
            <span className="dot" />
            {item.label}
            {typeof item.count === "number" && <span>{item.count}</span>}
          </button>
        ))}
      </div>

      <div className={`messages-layout ${mobileChat ? "mobile-chat-open" : ""}`}>
        <aside className="conversation-panel">
          <div className="conversation-search">
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher une discussion…"
            />
          </div>
          <div className="conversation-list">
            {filtered.map((conversation) => (
              <button
                key={conversation.profile.id}
                className={`conversation-item ${selectedId === conversation.profile.id ? "active" : ""}`}
                onClick={() => {
                  setSelectedId(conversation.profile.id);
                  setDirectPeer(conversation.profile);
                  setMobileChat(true);
                }}
              >
                <Avatar
                  src={conversation.profile.avatarUrl}
                  name={conversation.profile.name}
                  size={52}
                  online={conversation.profile.isOnline}
                />
                <div className="conversation-copy">
                  <div>
                    <strong>{conversation.profile.username || conversation.profile.name}</strong>
                    <time>{formatTime(conversation.lastMessageAt)}</time>
                  </div>
                  <p>
                    {conversation.lastMessageType === "voice" && <Mic size={12} />}
                    {conversation.lastMessage}
                  </p>
                </div>
                {conversation.unread > 0 && (
                  <span className="unread-count">{conversation.unread}</span>
                )}
              </button>
            ))}
            {!filtered.length && (
              <p className="conversation-empty">
                {tab === "requests"
                  ? "Aucune demande de message pour le moment."
                  : "Aucune discussion. Vos échanges apparaîtront ici."}
              </p>
            )}
          </div>
          <div className="conversation-footer">Messages privés · Vocaux 2 min max</div>
        </aside>

        <section className="chat-panel">
          {selected ? (
            <>
              <header className="chat-header">
                <button
                  className="icon-button chat-back"
                  onClick={() => setMobileChat(false)}
                  aria-label="Retour aux discussions"
                >
                  <ArrowLeft size={20} />
                </button>
                <Link href={`/profile/${selected.id}`} className="chat-header-peer">
                  <Avatar
                    src={selected.avatarUrl}
                    name={selected.name}
                    size={42}
                    online={selected.isOnline}
                  />
                  <div>
                    <h3>
                      {selected.username || selected.name}{" "}
                      {selected.isVerified && <VerifiedBadge />}
                    </h3>
                    <p>
                      <i className={selected.isOnline ? "online" : ""} />
                      {selected.isOnline ? t("messages.online") : t("messages.offline")}
                    </p>
                  </div>
                </Link>
                <button
                  className="icon-button call-button"
                  onClick={() => {
                    if (!user) return openAuth("login");
                    if (!user.hasSubscription) return openGate();
                    setIncomingCall(null);
                    setCallPeer(selected);
                  }}
                  aria-label={t("messages.call")}
                >
                  <Phone size={19} />
                </button>
              </header>

              <div className="chat-messages">
                <div className="chat-day">
                  <span>{t("messages.today")}</span>
                </div>
                {!messages.length && (
                  <div className="chat-empty-intro">
                    <Avatar src={selected.avatarUrl} name={selected.name} size={64} />
                    <strong>{selected.name}</strong>
                    <span>@{selected.username}</span>
                    <p>
                      {user
                        ? `Démarrez votre conversation avec ${selected.name.split(" ")[0]}.`
                        : `Connectez-vous pour envoyer votre premier message à ${selected.name.split(" ")[0]}.`}
                    </p>
                  </div>
                )}
                {messages.map((message) => {
                  const outgoing = user ? message.senderId === user.id : false;
                  return (
                    <div
                      key={message.id}
                      className={`message-row ${outgoing ? "outgoing" : "incoming"}`}
                    >
                      {!outgoing && (
                        <Avatar src={selected.avatarUrl} name={selected.name} size={28} />
                      )}
                      <div
                        className={`message-bubble ${message.type !== "text" ? "media-bubble" : ""}`}
                      >
                        {message.type === "voice" && message.mediaUrl ? (
                          <VoiceMessage
                            src={message.mediaUrl}
                            duration={message.duration ?? 1}
                            outgoing={outgoing}
                          />
                        ) : message.type === "image" && message.mediaUrl ? (
                          <a href={message.mediaUrl} target="_blank" rel="noreferrer">
                            <img
                              className="message-image"
                              src={message.mediaUrl}
                              alt={t("messages.photo")}
                            />
                          </a>
                        ) : (
                          <p>{message.content}</p>
                        )}
                        {message.type === "image" && message.content && <p>{message.content}</p>}
                        <time>
                          {new Date(message.createdAt).toLocaleTimeString("fr-FR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <div className="composer-area">
                {!user ? (
                  <div className="chat-guest-prompt">
                    <span>Connectez-vous pour écrire à {selected.name.split(" ")[0]}.</span>
                    <button
                      type="button"
                      className="button button-primary button-small"
                      onClick={() => openAuth("login")}
                    >
                      {t("auth.login")}
                    </button>
                  </div>
                ) : (
                  <>
                    {voicePreview && (
                      <div className="attachment-preview voice-preview">
                        <VoiceMessage
                          src={voicePreview.url}
                          duration={voicePreview.duration}
                          outgoing
                        />
                        <div>
                          <button
                            className="button button-primary button-small"
                            onClick={() => void sendMessage(undefined, "voice")}
                            disabled={sending}
                          >
                            <Send size={15} />
                            {t("messages.send")}
                          </button>
                          <button
                            className="icon-button"
                            onClick={() => setVoicePreview(null)}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>
                    )}
                    {photo && (
                      <div className="attachment-preview photo-preview">
                        <img src={photo.url} alt="Aperçu" />
                        <span>{photo.file.name}</span>
                        <button className="icon-button" onClick={() => setPhoto(null)}>
                          <X size={17} />
                        </button>
                      </div>
                    )}
                    {recording && (
                      <div className="recording-bar">
                        <span className="recording-dot" />
                        <strong>{t("messages.recording")}</strong>
                        <span>
                          {String(Math.floor(recordSeconds / 60)).padStart(2, "0")}:
                          {String(recordSeconds % 60).padStart(2, "0")} / 02:00
                        </span>
                        <div className="recording-progress">
                          <i style={{ width: `${(recordSeconds / 120) * 100}%` }} />
                        </div>
                        <button onClick={() => void stopRecording()}>
                          <Square size={14} fill="currentColor" />
                          {t("common.close")}
                        </button>
                      </div>
                    )}
                    <form className="composer" onSubmit={(event) => void sendMessage(event)}>
                      <input
                        ref={photoRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) setPhoto({ file, url: URL.createObjectURL(file) });
                        }}
                      />
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => photoRef.current?.click()}
                        disabled={recording}
                        aria-label={t("messages.attach")}
                      >
                        <ImagePlus size={20} />
                      </button>
                      <input
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder={
                          recording ? t("messages.recording") : t("messages.placeholder")
                        }
                        disabled={recording}
                      />
                      <button
                        type="button"
                        className={`record-button ${recording ? "recording" : ""}`}
                        onClick={() => (recording ? void stopRecording() : void startRecording())}
                        aria-label={t("messages.record")}
                      >
                        <Mic size={20} />
                      </button>
                      <button
                        className="send-button"
                        disabled={sending || recording || (!draft.trim() && !photo && !voicePreview)}
                      >
                        {sending ? <Spinner size={18} /> : <Send size={18} />}
                      </button>
                    </form>
                    <p className="composer-hint">
                      {t("messages.voiceLimit")} · Photos et vocaux privés
                    </p>
                  </>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              icon={<MessageCircle size={30} />}
              title={t("messages.empty")}
              text="Sélectionnez une discussion pour commencer à échanger."
            />
          )}
        </section>
      </div>

      {callPeer && (
        <AudioCallModal
          peer={callPeer}
          incomingCall={incomingCall}
          onClose={() => {
            setCallPeer(null);
            setIncomingCall(null);
          }}
        />
      )}
    </div>
  );
}
