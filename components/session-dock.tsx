"use client";

// Above the tab bar, on every client screen:
//   - on the session screen: the rest timer (as before);
//   - anywhere else, while a session is being logged: a small card to get back
//     to it, with the rest countdown if one is running. The rest keeps going
//     (and rings) whatever screen they're on (client feedback 2026-12-03).

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { activeSession, adjustRest, clearRest, endSession, IDLE_MS, type ActiveSession } from "@/lib/active-session";
import { unlockChime } from "@/lib/rest-chime";
import { useRestPush } from "@/lib/rest-push";
import RestTimer, { lateText, useCloseAfterDone, useRestCountdown } from "@/components/rest-timer";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function SessionDock() {
  const s = useSyncExternalStore(activeSession.subscribe, activeSession.get, activeSession.server);
  const pathname = usePathname();

  // Phones only play sound after a tap: any tap in the app unlocks the bell
  useEffect(() => {
    const unlock = () => unlockChime();
    document.addEventListener("pointerdown", unlock, { passive: true });
    return () => document.removeEventListener("pointerdown", unlock);
  }, []);

  const live = s && Date.now() - s.lastActive < IDLE_MS ? s : null;
  // Locked phone or app in the background: "Rest's over" comes as a notification
  useRestPush(live?.rest ?? null, live ? `/session/${live.id}` : "/today");

  if (!live) return null;
  if (pathname === `/session/${live.id}`) {
    return live.rest ? <RestTimer key={live.rest.until} until={live.rest.until} total={live.rest.total} onDone={clearRest} onAdjust={adjustRest} /> : null;
  }
  return (
    <>
      {/* room for the card at the end of the page */}
      <div className="h-16" aria-hidden />
      <Card s={live} />
    </>
  );
}

function Card({ s }: { s: ActiveSession }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4">
      {s.rest ? <RestCard s={s} rest={s.rest} /> : <Plain s={s} />}
    </div>
  );
}

const box = "flex w-full max-w-md items-center gap-2 overflow-hidden rounded-2xl pl-4 pr-2 py-2 shadow-lg";

function Plain({ s }: { s: ActiveSession }) {
  return (
    <div className={`${box} bg-ink text-white`}>
      <Link href={`/session/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-1">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
          <span className="absolute inline-flex h-full w-full rounded-full bg-done opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-done" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{s.label}</span>
          <span className="block text-xs text-white/70">
            {s.done} of {s.total} sets · tap to carry on
          </span>
        </span>
        <span className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-ink">Back ›</span>
      </Link>
      <button onClick={() => endSession(s.id)} aria-label="Hide: I've finished this session" className="shrink-0 px-2 py-2 text-white/60">
        ✕
      </button>
    </div>
  );
}

function RestCard({ s, rest }: { s: ActiveSession; rest: { until: number; total: number } }) {
  const { left, late } = useRestCountdown(rest.until);
  useCloseAfterDone(left === 0, clearRest);
  const done = left === 0;
  return (
    <div
      role={done ? "alert" : undefined}
      className={`${box} text-white transition-colors ${done ? "bg-amber motion-safe:animate-[restdone_0.5s_ease-out_2]" : "bg-ink"}`}
    >
      <Link href={`/session/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-1">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{done ? "🔔 Rest's over" : <>Rest <span className="tabular-nums">{mmss(left)}</span></>}</span>
          <span className="block truncate text-xs text-white/80">
            {done ? `${lateText(late)}Next set: ${s.label}` : `${s.label} · ${s.done} of ${s.total} sets`}
          </span>
        </span>
        <span className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-ink">Back ›</span>
      </Link>
    </div>
  );
}
