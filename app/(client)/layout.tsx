import TabBar, { type Tab } from "@/components/tab-bar";
import SyncStatus from "@/components/sync-status";
import UploadBar from "@/components/upload-bar";
import SessionDock from "@/components/session-dock";
import AppRefresh from "@/components/app-refresh";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Suspense } from "react";
import TourGate from "@/components/tour-gate";
import { tourOn } from "@/lib/tour";
import { createAdminClient } from "@/lib/supabase/admin";
import { announceFirstSignIn, markFirstSeen } from "@/lib/app-feedback";
import { waitUntil } from "@vercel/functions";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isOnboarding } from "@/lib/status";
import { termsCurrent } from "@/lib/terms";
import { needsGuardian } from "@/lib/guardian";

const ONBOARDING_TABS: Tab[] = [
  { href: "/start", label: "Getting started", icon: "today" },
  { href: "/chat", label: "Chat", icon: "chat" },
  { href: "/me", label: "Me", icon: "me" },
];

const TABS: Tab[] = [
  { href: "/today", label: "Today", icon: "today" },
  { href: "/plan", label: "Plan", icon: "plan" },
  { href: "/progress", label: "Progress", icon: "progress" },
  { href: "/chat", label: "Chat", icon: "chat" },
  { href: "/me", label: "Me", icon: "me" },
];

// While onboarding (Waitlisted → Post-Assessment) a client sees only these
const ONBOARDING_PATHS = ["/start", "/me", "/chat", "/book", "/app-feedback"];

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const { client } = await requireClient();
  const onboarding = isOnboarding(client.status);
  const path = headers().get("x-pathname") ?? "";
  // Terms first: on first sign-in, and again whenever the terms change
  if (!termsCurrent(client.terms_version)) redirect(`/terms?next=${encodeURIComponent(path || "/")}`);
  // Under 18: a parent or guardian agrees too
  if (needsGuardian(client)) redirect(`/terms/guardian?next=${encodeURIComponent(path || "/")}`);
  if (onboarding && !ONBOARDING_PATHS.some((p) => path === p || path.startsWith(p + "/"))) redirect("/start");
  const { count } = await createClient()
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("client_id", client.id)
    .eq("sender", "coach")
    .is("read_at", null);
  // Remember the first time they used the app (for the one-week feedback ask)
  // (only until it's recorded, and without holding up the page)
  const admin = createAdminClient();
  if (admin && !client.app_first_seen_at) {
    waitUntil(
      markFirstSeen(admin, client.id)
        .then((first) => (first ? announceFirstSignIn(admin, first) : undefined))
        .catch(() => undefined)
    );
  }
  const tabs = (onboarding ? ONBOARDING_TABS : TABS).map((t) => (t.href === "/chat" ? { ...t, badge: count ?? 0 } : t));
  return (
    <>
      <main className="mx-auto min-h-screen max-w-md px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
        {children}
      </main>
      <SyncStatus />
      <UploadBar clientId={client.id} />
      <AppRefresh />
      {!onboarding && <SessionDock />}
      <TabBar tabs={tabs} badgeAt={Date.now()} />
      <Suspense fallback={null}>
        <TourGate live={!onboarding && tourOn(client.name)} firstName={client.name.trim().split(/\s+/)[0]} />
      </Suspense>
    </>
  );
}
