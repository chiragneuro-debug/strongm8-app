import TabBar, { SideNav, type Tab } from "@/components/tab-bar";
import Logo from "@/components/brand/logo";
import SignOutButton from "@/components/sign-out-button";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const TABS: Tab[] = [
  { href: "/coach", label: "Clients", icon: "clients", exact: true },
  { href: "/coach/waitlist", label: "Waitlist", icon: "waitlist" },
  { href: "/coach/programs", label: "Programs", icon: "programs" },
  { href: "/coach/inbox", label: "Inbox", icon: "inbox" },
  { href: "/coach/calendar", label: "Calendar", icon: "calendar" },
  { href: "/coach/payments", label: "Payments", icon: "payments" },
];

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireCoach();
  const sb = createClient();
  const [{ count: unread }, { count: videos }, { count: leads }] = await Promise.all([
    sb.from("messages").select("id", { count: "exact", head: true }).eq("sender", "client").is("read_at", null),
    sb.from("media_uploads").select("id", { count: "exact", head: true }).eq("kind", "form_video").is("reviewed_at", null),
    sb.from("waitlist_leads").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  const tabs = TABS.map((t) =>
    t.href === "/coach/inbox" ? { ...t, badge: (unread ?? 0) + (videos ?? 0) } : t.href === "/coach/waitlist" ? { ...t, badge: leads ?? 0 } : t
  );
  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-56 shrink-0 flex-col gap-6 border-r border-line bg-white px-3 py-5 md:flex">
        <div className="px-3">
          <Logo />
          <p className="mt-0.5 text-xs text-muted">Coach · {viewer.coach.name}</p>
        </div>
        <SideNav tabs={tabs} />
        <div className="mt-auto px-3">
          <SignOutButton />
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))] md:px-8 md:pb-10">
        {children}
      </main>
      <div className="md:hidden">
        <TabBar tabs={tabs} />
      </div>
    </div>
  );
}
