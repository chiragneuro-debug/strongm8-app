import TabBar, { SideNav, type Tab } from "@/components/tab-bar";
import Logo from "@/components/brand/logo";
import SignOutButton from "@/components/sign-out-button";
import AppRefresh from "@/components/app-refresh";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { unreadMessages } from "@/lib/inbox";

// Pages that live under More on the phone
const MORE = ["/coach/more", "/coach/ai", "/coach/programs", "/coach/library", "/coach/waitlist", "/coach/payments", "/coach/finances", "/coach/notifications", "/coach/app-feedback"];

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireCoach();
  const sb = createClient();
  const [{ total: unread }, { count: videos }, { count: leads }] = await Promise.all([
    unreadMessages(sb),
    sb.from("media_uploads").select("id", { count: "exact", head: true }).eq("kind", "form_video").is("reviewed_at", null),
    sb.from("waitlist_leads").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  const inbox = (unread ?? 0) + (videos ?? 0);

  // Phone: five tabs. Desktop sidebar: everything.
  const phone: Tab[] = [
    { href: "/coach", label: "Today", icon: "home", exact: true },
    { href: "/coach/clients", label: "Clients", icon: "clients" },
    { href: "/coach/inbox", label: "Inbox", icon: "inbox", badge: inbox },
    { href: "/coach/calendar", label: "Calendar", icon: "calendar" },
    { href: "/coach/more", label: "More", icon: "more", badge: leads ?? 0, also: MORE.slice(1) },
  ];
  const side: Tab[] = [
    phone[0], phone[1], phone[2], phone[3],
    { href: "/coach/ai", label: "Ask AI", icon: "ai" },
    { href: "/coach/programs", label: "Plans", icon: "programs" },
    { href: "/coach/library", label: "Library", icon: "library" },
    { href: "/coach/waitlist", label: "Waitlist", icon: "waitlist", badge: leads ?? 0 },
    { href: "/coach/payments", label: "Payments", icon: "payments" },
    { href: "/coach/finances", label: "Finances", icon: "finances" },
    { href: "/coach/notifications", label: "Notifications", icon: "bell" },
    { href: "/coach/app-feedback", label: "App feedback", icon: "feedback" },
  ];
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col gap-6 border-r border-line bg-white px-3 py-5 md:flex">
        <div className="px-3">
          <Logo />
          <p className="mt-0.5 text-xs text-muted">Coach · {viewer.coach.name}</p>
        </div>
        <SideNav tabs={side} />
        <div className="mt-auto px-3">
          <SignOutButton />
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-28 has-[[data-wide]]:max-w-[1400px] pt-[max(1.5rem,env(safe-area-inset-top))] md:px-8 md:pb-10">
        {children}
      </main>
      <AppRefresh />
      <div className="md:hidden">
        <TabBar tabs={phone} />
      </div>
    </div>
  );
}
