"use client";

import { clearAllDrafts } from "@/lib/draft-store";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { turnOffPushHere } from "@/components/push-setup";

export default function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();

  async function handleSignOut() {
    let unsent = 0;
    try {
      unsent = JSON.parse(localStorage.getItem("sm8-outbox-v1") ?? "[]").length;
    } catch {
      /* ignore */
    }
    if (unsent && !confirm(`${unsent} logged change${unsent === 1 ? " hasn't" : "s haven't"} synced yet. Signing out now will lose ${unsent === 1 ? "it" : "them"}. Sign out anyway?`)) {
      return;
    }
    // Stop this phone getting the signed-out person's notifications
    await turnOffPushHere();
    const supabase = createClient();
    await supabase.auth.signOut();
    // Forget pages saved for offline use and any unsent logs from this account
    try {
      navigator.serviceWorker?.controller?.postMessage({ type: "clear" });
      localStorage.removeItem("sm8-outbox-v1");
      localStorage.removeItem("signed-links:v1");
      clearAllDrafts();
    } catch {
      /* ignore */
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <button
      onClick={handleSignOut}
      className={className ?? "text-sm text-muted underline underline-offset-2"}
    >
      Sign out
    </button>
  );
}
