"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Shown when this client had a call in the last few hours and its notes
 * aren't in yet: looks for them once on opening the page, and shows them
 * straight away if Gemini has finished.
 */
export default function CallNotesCheck({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "none" | "found">("checking");
  useEffect(() => {
    let live = true;
    fetch("/api/call-notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId }) })
      .then((r) => r.json())
      .then((r: { saved?: number }) => {
        if (!live) return;
        if ((r.saved ?? 0) > 0) {
          setState("found");
          router.refresh();
        } else setState("none");
      })
      .catch(() => live && setState("none"));
    return () => {
      live = false;
    };
  }, [clientId, router]);
  if (state === "found") return null;
  return (
    <p className="mb-2 rounded-lg bg-paper px-2.5 py-1.5 text-xs text-muted">
      {state === "checking"
        ? "Looking for notes from today's call…"
        : "No notes from today's call yet. Gemini usually adds them 15-20 minutes after the call ends; the app checks every 15 minutes."}
    </p>
  );
}
