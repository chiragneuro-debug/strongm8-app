"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const KEY = "sm8-app-feedback-later";

/** Today, a week in: "How's the app working for you?" ("Not now" hides it for 3 days). */
export default function AppFeedbackCard() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const later = Number(localStorage.getItem(KEY) ?? 0);
    setShow(Date.now() - later > 3 * 86400000);
  }, []);
  if (!show) return null;
  return (
    <div className="rounded-2xl border border-navy/30 bg-navy-tint p-4">
      <p className="font-semibold text-ink">How&apos;s the app working for you?</p>
      <p className="mt-0.5 text-sm text-ink/80">You&apos;ve been using it for a week. It&apos;s in beta, so tell Chirag what works and what doesn&apos;t. It takes a minute.</p>
      <div className="mt-3 flex items-center gap-4">
        <Link href="/app-feedback" className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white">Give feedback</Link>
        <button onClick={() => { localStorage.setItem(KEY, String(Date.now())); setShow(false); }} className="text-sm text-muted">Not now</button>
      </div>
    </div>
  );
}
