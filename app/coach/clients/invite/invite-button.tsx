"use client";

import { useState, useTransition } from "react";
import { markMoveInvite } from "@/app/actions/move-invite";

/** Opens WhatsApp with the message filled in (Chirag presses send there) and ticks the client off. */
export default function InviteButton({ clientId, href, sent }: { clientId: string; href: string; sent: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (v: boolean) => start(async () => {
    setError(null);
    try {
      await markMoveInvite(clientId, v);
    } catch (e) {
      setError((e as Error).message);
    }
  });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={() => !sent && run(true)}
        className={`rounded-lg px-3 py-2 text-sm font-semibold ${sent ? "border border-line bg-white text-[#1E7A4A]" : "bg-[#1E7A4A] text-white"}`}
      >
        💬 {sent ? "Send again" : "Send on WhatsApp"}
      </a>
      {sent && (
        <button disabled={pending} onClick={() => run(false)} className="text-sm text-muted underline-offset-2 hover:underline">
          Not sent after all
        </button>
      )}
      {error && <span className="text-sm text-red-700">{error}</span>}
    </div>
  );
}
