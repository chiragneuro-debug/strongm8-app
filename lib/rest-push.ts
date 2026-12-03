"use client";

import { useEffect, useRef } from "react";
import { restSoundOn } from "@/lib/rest-chime";

// Asks the server to send "Rest's over" as a notification, for when the phone
// is locked or the app is in the background (app/api/rest-timer). keepalive
// lets the request go out even as the phone locks.

function post(body: { ms: number | null; url?: string }) {
  try {
    void fetch("/api/rest-timer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
  } catch {
    /* offline: the in-app bell still rings when they come back */
  }
}

export const scheduleRestPush = (ms: number, url: string) => post({ ms: Math.round(ms), url });
export const cancelRestPush = () => post({ ms: null });

/**
 * While a rest runs, the server is asked to send "Rest's over" at the end.
 * If the app is on screen 2 seconds before the end, that's cancelled and the
 * in-app bell rings instead (so it doesn't ring twice); if the phone then
 * locks, it's asked again.
 */
export function useRestPush(rest: { until: number } | null, url: string) {
  const pushed = useRef(false);
  useEffect(() => {
    // 🔕 on the timer: no bell anywhere, so no notification either
    if (!rest || !restSoundOn()) {
      if (pushed.current) cancelRestPush();
      pushed.current = false;
      return;
    }
    const left = () => rest.until - Date.now();
    // a short pause so ±15 taps send one request
    const start = setTimeout(() => {
      if (left() > 3000) {
        scheduleRestPush(left(), url);
        pushed.current = true;
      }
    }, 600);
    const nearEnd = setTimeout(() => {
      if (pushed.current && document.visibilityState === "visible" && left() > 0) {
        cancelRestPush();
        pushed.current = false;
      }
    }, Math.max(0, left() - 2000));
    const onHide = () => {
      if (document.visibilityState === "hidden" && !pushed.current && left() > 500) {
        scheduleRestPush(left(), url);
        pushed.current = true;
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(start);
      clearTimeout(nearEnd);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [rest, url]);
}
