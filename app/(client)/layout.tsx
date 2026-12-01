import TabBar, { type Tab } from "@/components/tab-bar";
import SyncStatus from "@/components/sync-status";
import AppRefresh from "@/components/app-refresh";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Suspense } from "react";
import TourGate from "@/components/tour-gate";
import { tourOn } from "@/lib/tour";
import { createAdminClient } from "@/lib/supabase/admin";
import { markFirstSeen } from "@/lib/app-feedback";

const TABS: Tab[] = [
  { href: "/today", label: "Today", icon: "today" },
  { href: "/plan", label: "Plan", icon: "plan" },
  { href: "/progress", label: "Progress", icon: "progress" },
  { href: "/chat", label: "Chat", icon: "chat" },
  { href: "/me", label: "Me", icon: "me" },
];

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const { client } = await requireClient();
  const { count } = await createClient()
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("client_id", client.id)
    .eq("sender", "coach")
    .is("read_at", null);
  // Beta: remember the first time they used the app (for the one-week feedback ask)
  const admin = createAdminClient();
  if (admin) await markFirstSeen(admin, client.id).catch(() => {});
  const tabs = TABS.map((t) => (t.href === "/chat" ? { ...t, badge: count ?? 0 } : t));
  return (
    <>
      <main className="mx-auto min-h-screen max-w-md px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
        {children}
      </main>
      <SyncStatus />
      <AppRefresh />
      <TabBar tabs={tabs} />
      <Suspense fallback={null}>
        <TourGate live={tourOn(client.name)} firstName={client.name.trim().split(/\s+/)[0]} />
      </Suspense>
    </>
  );
}
