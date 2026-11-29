"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { lastSyncedAt, lastWriteAt, pendingCount } from "@/lib/outbox";

// When this phone first showed each copy of a screen (copy id → phone time)
const firstShown = new Map<number, number>();
// A save that lands within this long before a screen appears may have arrived
// while the screen was loading, so the screen may not include it.
const RACE_MS = 5000;
// The latest save a reload has already been done for (so one save → one reload)
let handledSync = 0;

// Put on screens that summarise what was logged (Plan, Today) so they never
// sit on old data:
// - changes still being sent: SyncStatus reloads the screen once they arrive;
// - a change that reached the server while this screen was loading: reload now;
// - an earlier copy of the screen reused after something was logged: reload now.
export default function FreshData({ renderedAt }: { renderedAt: number }) {
  const router = useRouter();
  useEffect(() => {
    const now = Date.now();
    const shown = firstShown.get(renderedAt);
    if (shown === undefined) firstShown.set(renderedAt, now);
    if (pendingCount() > 0) return;
    const reusedAfterWrite = shown !== undefined && lastWriteAt() > shown;
    const synced = lastSyncedAt();
    const syncedWhileLoading = shown === undefined && synced > handledSync && now - synced < RACE_MS;
    if (reusedAfterWrite || syncedWhileLoading) {
      handledSync = synced;
      router.refresh();
    }
  }, [renderedAt, router]);
  return null;
}
