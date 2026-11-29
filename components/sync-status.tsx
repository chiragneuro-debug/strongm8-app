"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { flush, subscribe } from "@/lib/outbox";

// Small banner showing whether logged data has reached the server yet.
export default function SyncStatus() {
  const [s, setS] = useState({ pending: 0, syncing: false, lastError: null as string | null, synced: 0 });
  const [online, setOnline] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const lastSynced = useRef(0);

  // Once a change reaches the server, reload the screen's data so Plan and
  // Today show it straight away. Not on the logging screen itself: it already
  // shows what was entered, and reloading after every set is wasted work.
  useEffect(() => {
    if (s.synced === lastSynced.current) return;
    lastSynced.current = s.synced;
    if (!pathname.startsWith("/session/")) {
      // this screen now includes the change: FreshData needn't reload for it
      router.refresh();
    }
  }, [s.synced, pathname, router]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const unsub = subscribe(setS);
    void flush();
    return () => {
      unsub();
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (online && s.pending === 0 && !s.lastError) return null;

  const offlineMsg = s.pending
    ? `Offline · ${s.pending} change${s.pending === 1 ? "" : "s"} saved on your phone`
    : "Offline · anything you log is saved on your phone";

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-30 flex justify-center px-4 pt-[max(0.5rem,env(safe-area-inset-top))]"
    >
      <p className="rounded-full bg-ink/90 px-3 py-1 text-xs font-medium text-white shadow">
        {!online ? offlineMsg : s.lastError && !s.pending ? s.lastError : s.syncing ? "Syncing…" : `${s.pending} to sync`}
      </p>
    </div>
  );
}
