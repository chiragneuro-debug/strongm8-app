"use client";

// The sound when a rest ends (client feedback 2026-12-03: "a bell or pop-up
// when rest time is up"). Phones only let a page make sound after a tap, so
// the first tap on the session screen unlocks it. The chime is short and
// asks iOS to lower (not stop) the client's music while it plays.

const KEY = "sm8:rest-sound";
let ctx: AudioContext | null = null;

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

export const restSoundOn = () => typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "off";
export const setRestSound = (on: boolean) => localStorage.setItem(KEY, on ? "on" : "off");

/** Call from a tap: creates/resumes the audio so the chime can play later. */
export function unlockChime() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") void ctx.resume();
    // a silent blip, which iOS needs inside the tap to really unlock
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  } catch {
    /* no sound on this phone */
  }
}

/** Three rising bell notes, about a second. */
export function playChime() {
  if (!ctx || !restSoundOn()) return;
  try {
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession) nav.audioSession.type = "transient";
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime + 0.02;
    [880, 1108.7, 1318.5].forEach((f, k) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      const t = t0 + k * 0.22;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g).connect(ctx!.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
    setTimeout(() => {
      if (nav.audioSession) nav.audioSession.type = "auto";
    }, 1400);
  } catch {
    /* ignore */
  }
}
