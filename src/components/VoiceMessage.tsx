"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play } from "lucide-react";

export function VoiceMessage({ src, duration, outgoing = false }: { src: string; duration: number; outgoing?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const update = () => setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
    const end = () => setPlaying(false);
    audio.addEventListener("timeupdate", update); audio.addEventListener("ended", end);
    return () => { audio.removeEventListener("timeupdate", update); audio.removeEventListener("ended", end); };
  }, []);

  function toggle() {
    const audio = audioRef.current; if (!audio) return;
    if (playing) audio.pause(); else void audio.play();
    setPlaying(!playing);
  }
  function cycleSpeed() {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next); if (audioRef.current) audioRef.current.playbackRate = next;
  }
  const seconds = Math.max(1, Math.round(duration));
  return (
    <div className={`voice-message ${outgoing ? "outgoing" : ""}`}>
      <audio ref={audioRef} src={src} preload="metadata" />
      <button className="voice-play" onClick={toggle} aria-label={playing ? "Pause" : "Lire"}>{playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</button>
      <div className="voice-body"><div className="voice-wave">{Array.from({ length: 25 }).map((_, index) => <i key={index} style={{ height: `${7 + ((index * 7 + Math.round(duration)) % 20)}px`, opacity: index / 25 <= progress ? 1 : 0.35 }} />)}</div><div className="voice-meta"><span><Mic size={11} /> {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span><button onClick={cycleSpeed}>×{speed}</button></div></div>
    </div>
  );
}
