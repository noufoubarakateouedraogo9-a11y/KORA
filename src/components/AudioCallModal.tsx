"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Phone, PhoneOff, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { Profile } from "@/lib/types";
import { useApp } from "./AppProvider";
import { Avatar, Spinner } from "./ui";

type CallRecord = { id: string; callerId: string; calleeId: string; status: string; offer: string | null; answer: string | null };

function waitForIce(peer: RTCPeerConnection) {
  return new Promise<void>((resolve) => {
    if (peer.iceGatheringState === "complete") return resolve();
    const timeout = setTimeout(done, 3500);
    function done() { peer.removeEventListener("icegatheringstatechange", check); clearTimeout(timeout); resolve(); }
    function check() { if (peer.iceGatheringState === "complete") done(); }
    peer.addEventListener("icegatheringstatechange", check);
  });
}

export function AudioCallModal({ peer, incomingCall, onClose }: { peer: Profile; incomingCall?: CallRecord | null; onClose: () => void }) {
  const { t } = useI18n();
  const { notify } = useApp();
  const [state, setState] = useState<"incoming" | "connecting" | "ringing" | "active">(incomingCall ? "incoming" : "connecting");
  const [callId, setCallId] = useState(incomingCall?.id ?? "");
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const closedRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const cleanup = useCallback(() => {
    closedRef.current = true;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    pcRef.current?.close(); pcRef.current = null;
  }, []);

  const startOutgoing = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => { const audio = new Audio(); audio.srcObject = event.streams[0]; void audio.play().catch(() => {}); };
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer); await waitForIce(pc);
      const response = await fetch("/api/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ calleeId: peer.id, offer: JSON.stringify(pc.localDescription) }) });
      const data = await response.json();
      if (!response.ok || !data.call) throw new Error(data.error);
      setCallId(data.call.id); setState("ringing");
    } catch { notify(t("call.unavailable"), "error"); cleanup(); closeRef.current(); }
  }, [peer.id, notify, t, cleanup]);

  useEffect(() => { if (!incomingCall) void startOutgoing(); return cleanup; }, [incomingCall, startOutgoing, cleanup]);

  const accept = useCallback(async () => {
    if (!incomingCall?.offer) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); streamRef.current = stream;
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] }); pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => { const audio = new Audio(); audio.srcObject = event.streams[0]; void audio.play().catch(() => {}); };
      await pc.setRemoteDescription(JSON.parse(incomingCall.offer));
      const answer = await pc.createAnswer(); await pc.setLocalDescription(answer); await waitForIce(pc);
      await fetch("/api/calls", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callId: incomingCall.id, status: "active", answer: JSON.stringify(pc.localDescription) }) });
      setCallId(incomingCall.id); setState("active");
    } catch { notify(t("call.unavailable"), "error"); closeRef.current(); }
  }, [incomingCall, notify, t]);

  useEffect(() => {
    if (!callId) return;
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/calls?callId=${callId}`); const data = await response.json();
        const call = data.call as CallRecord | undefined; if (!call || closedRef.current) return;
        if (call.status === "ended" || call.status === "declined") { cleanup(); closeRef.current(); return; }
        if (call.answer && pcRef.current && state !== "active") {
          await pcRef.current.setRemoteDescription(JSON.parse(call.answer)); setState("active");
        }
      } catch { /* le prochain tick retente */ }
    }, 1500);
    return () => clearInterval(timer);
  }, [callId, state, cleanup]);

  useEffect(() => {
    if (state !== "active") return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [state]);

  async function end() {
    if (callId) await fetch("/api/calls", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callId, status: "ended" }) }).catch(() => {});
    cleanup(); closeRef.current();
  }
  async function decline() {
    if (incomingCall) await fetch("/api/calls", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ callId: incomingCall.id, status: "declined" }) });
    cleanup(); closeRef.current();
  }
  function toggleMute() {
    const next = !muted; setMuted(next);
    streamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
  }

  return <div className="modal-backdrop call-backdrop"><section className="call-modal"><button className="icon-button call-close" onClick={() => void end()}><X size={20} /></button><div className={`call-orb ${state === "active" ? "active" : ""}`}><Avatar src={peer.avatarUrl} name={peer.name} size={126} /><i /><i /></div><span className="eyebrow">{t("messages.call")}</span><h2>{peer.name}</h2><p>{state === "incoming" ? t("call.incoming") : state === "active" ? `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}` : state === "ringing" ? t("call.ringing") : t("call.connecting")}</p>{state === "connecting" && <Spinner />}{state === "incoming" ? <div className="call-actions"><button className="call-control decline" onClick={() => void decline()}><PhoneOff size={24} /><span>{t("call.decline")}</span></button><button className="call-control accept" onClick={() => void accept()}><Phone size={24} /><span>{t("call.accept")}</span></button></div> : <div className="call-actions"><button className={`call-control ${muted ? "muted" : ""}`} onClick={toggleMute}>{muted ? <MicOff size={23} /> : <Mic size={23} />}<span>{muted ? t("call.unmute") : t("call.mute")}</span></button><button className="call-control end" onClick={() => void end()}><PhoneOff size={24} /><span>{t("call.end")}</span></button></div>}<small>WebRTC · Connexion chiffrée</small></section></div>;
}
