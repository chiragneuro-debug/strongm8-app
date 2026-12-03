"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { WHATS_NEW_SEEN_KEY, WHATS_NEW_VERSION } from "@/lib/whats-new";

/** Today: "New in the app" until they've opened What's new (or dismissed it). */
export default function WhatsNewCard() {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(localStorage.getItem(WHATS_NEW_SEEN_KEY) !== WHATS_NEW_VERSION), []);
  if (!show) return null;
  return (
    <div className="rounded-2xl border border-navy/30 bg-navy-tint p-4">
      <p className="font-semibold text-ink">✨ New in the app</p>
      <p className="mt-0.5 text-sm text-ink/80">Send all your videos at once, sound removed; your targets filled in for you; fill in missed days, and more.</p>
      <div className="mt-3 flex items-center gap-4">
        <Link href="/whats-new" className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white">
          See what&apos;s new
        </Link>
        <button
          onClick={() => {
            localStorage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW_VERSION);
            setShow(false);
          }}
          className="text-sm text-muted"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
