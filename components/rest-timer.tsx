"use client";

// The rest countdown above the tab bar. When it ends: a chime (🔔 turns it
// off), a buzz on Android, and an amber "Rest's over" card that stays up
// for 20 seconds or until the next set. With the phone locked, the bell comes
// as a notification instead (session-logger + app/api/rest-timer).

import { useEffect, useState } from "react";
import { playChime, restSoundOn, setRestSound } from "@/lib/rest-chime";

// Each rest rings once, even if the timer moves between the session screen
// and the dock above the tab bar
const rung = new Set<number>();

/** Seconds left, and how long ago it ended (when the app was in the background). Rings at the end. */
export function useRestCountdown(until: number) {
  const [left, setLeft] = useState(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
  const [late, setLate] = useState(0);
  useEffect(() => {
    const tick = () => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && !rung.has(until)) {
        rung.add(until);
        const ago = Math.floor((Date.now() - until) / 1000);
        setLate(ago);
        // Only ring if it's just happened (not when coming back to the app minutes later)
        if (ago < 5) {
          playChime();
          if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
        }
      }
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [until]);
  return { left, late };
}

/** Once a rest is over it stays up for 20 seconds, then closes (the next set closes it too). */
export function useCloseAfterDone(done: boolean, onDone: () => void) {
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(onDone, 20000);
    return () => clearTimeout(t);
  }, [done, onDone]);
}

export const lateText = (late: number) => (late >= 5 ? `Ended ${late < 60 ? `${late}s` : `${Math.floor(late / 60)} min`} ago. ` : "");

export default function RestTimer({ until, total, onDone, onAdjust }: { until: number; total: number; onDone: () => void; onAdjust: (deltaSecs: number) => void }) {
  const [sound, setSound] = useState(true);
  useEffect(() => setSound(restSoundOn()), []);
  // The bell on a locked phone comes as a notification: say so if they're off
  const [noPush, setNoPush] = useState(false);
  useEffect(() => setNoPush(typeof Notification === "undefined" || Notification.permission !== "granted"), []);
  const { left, late } = useRestCountdown(until);
  useCloseAfterDone(left === 0, onDone);

  const done = left === 0;
  const pct = total ? (left / total) * 100 : 0;
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4">
      <div
        role={done ? "alert" : undefined}
        className={`flex w-full max-w-md items-center gap-3 overflow-hidden rounded-2xl px-4 py-3 text-white shadow-lg transition-colors ${done ? "bg-amber motion-safe:animate-[restdone_0.5s_ease-out_2]" : "bg-ink"}`}
      >
        <div className="flex-1">
          {done ? (
            <>
              <p className="text-lg font-bold leading-tight">🔔 Rest&apos;s over</p>
              <p className="text-sm text-white/90">{lateText(late)}Time for your next set</p>
            </>
          ) : (
            <>
              <p className="text-xs uppercase tracking-wider text-white/60">Rest</p>
              <p className="text-xl font-bold tabular-nums">
                {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
              </p>
              <div className="mt-1 h-1 rounded-full bg-white/20">
                <div className="h-1 rounded-full bg-amber transition-[width]" style={{ width: `${pct}%` }} />
              </div>
              {noPush && <p className="mt-1 text-[11px] leading-tight text-white/60">Turn on notifications in Me to hear this with your phone locked</p>}
            </>
          )}
        </div>
        <button
          onClick={() => {
            setRestSound(!sound);
            setSound(!sound);
          }}
          aria-label={sound ? "Turn the rest sound off" : "Turn the rest sound on"}
          aria-pressed={sound}
          className="rounded-lg bg-white/15 px-2.5 py-2 text-sm"
        >
          {sound ? "🔔" : "🔕"}
        </button>
        {left > 0 && (
          <>
            <button onClick={() => onAdjust(-15)} aria-label="15 seconds less" className="rounded-lg bg-white/15 px-2.5 py-2 text-sm font-medium tabular-nums">
              −15
            </button>
            <button onClick={() => onAdjust(15)} aria-label="15 seconds more" className="rounded-lg bg-white/15 px-2.5 py-2 text-sm font-medium tabular-nums">
              +15
            </button>
          </>
        )}
        <button onClick={onDone} className={`rounded-lg px-3 py-2 text-sm font-medium ${done ? "bg-white text-ink" : "bg-white/15"}`}>
          {done ? "OK" : "Skip"}
        </button>
      </div>
    </div>
  );
}
