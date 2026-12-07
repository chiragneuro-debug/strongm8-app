"use client";

import { clearAllDrafts } from "@/lib/draft-store";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { deleteMyAccount } from "@/app/actions/account";

// Me → Delete my account. Says what goes and what's kept, then asks for DELETE.
export default function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    let res: Awaited<ReturnType<typeof deleteMyAccount>>;
    try {
      res = await deleteMyAccount(text);
    } catch {
      res = { error: "Couldn't reach StrongM8. Check your connection and try again." };
    }
    if ("error" in res) {
      setError(res.error);
      setBusy(false);
      return;
    }
    // The account is gone: forget everything this phone kept for it
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await (await reg?.pushManager?.getSubscription())?.unsubscribe();
      navigator.serviceWorker?.controller?.postMessage({ type: "clear" });
      localStorage.removeItem("sm8-outbox-v1");
      clearAllDrafts();
    } catch {
      /* ignore */
    }
    await createClient().auth.signOut().catch(() => {});
    window.location.href = "/login?deleted=1";
  }

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="text-sm text-muted underline underline-offset-2">
        Delete my account
      </button>
    );

  return (
    <div role="alertdialog" aria-label="Delete my account" className="rounded-2xl border border-amber/60 bg-white p-4 text-left">
      <p className="font-semibold text-ink">Delete your account?</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">
        <li>Your membership stops now, and you won&apos;t be charged again.</li>
        <li>
          Your plans, logs, check-ins, chat, photos and videos, assessments and health answers are deleted for good. Chirag can&apos;t get them back.
        </li>
        <li>Payment records (with your name and email) are kept for 8 years, as tax law requires.</li>
      </ul>
      <label className="mt-3 block text-sm text-ink">
        Type <span className="font-semibold">DELETE</span> to confirm
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          className="mt-1 block w-full rounded-xl border border-line px-3 py-2 text-base outline-none focus:border-navy"
        />
      </label>
      {error && <p className="mt-2 text-sm text-[#9A5419]">{error}</p>}
      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={run}
          disabled={busy || text.trim().toUpperCase() !== "DELETE"}
          className="rounded-xl bg-[#9A5419] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? "Deleting…" : "Delete my account"}
        </button>
        <button
          onClick={() => {
            setOpen(false);
            setText("");
            setError(null);
          }}
          disabled={busy}
          className="text-sm font-medium text-muted"
        >
          Keep my account
        </button>
      </div>
    </div>
  );
}
