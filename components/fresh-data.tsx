"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { lastWriteAt } from "@/lib/outbox";

// When this phone first showed each copy of a screen (copy id → phone time)
const firstShown = new Map<number, number>();

// Put on screens that summarise what was logged (Plan, Today). The app can
// show an earlier copy of a screen when you switch tabs; if something was
// logged since that copy was first shown, reload its data. Changes still
// being sent are covered by SyncStatus, which reloads once they arrive.
export default function FreshData({ renderedAt }: { renderedAt: number }) {
  const router = useRouter();
  useEffect(() => {
    const shown = firstShown.get(renderedAt);
    if (shown === undefined) {
      firstShown.set(renderedAt, Date.now());
      return;
    }
    if (lastWriteAt() > shown) router.refresh();
  }, [renderedAt, router]);
  return null;
}
