import TabBar, { type Tab } from "@/components/tab-bar";
import SyncStatus from "@/components/sync-status";
import { requireClient } from "@/lib/auth";

const TABS: Tab[] = [
  { href: "/today", label: "Today", icon: "today" },
  { href: "/plan", label: "Plan", icon: "plan" },
  { href: "/progress", label: "Progress", icon: "progress" },
  { href: "/chat", label: "Chat", icon: "chat" },
  { href: "/me", label: "Me", icon: "me" },
];

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  await requireClient();
  return (
    <>
      <main className="mx-auto min-h-screen max-w-md px-4 pb-28 pt-[max(1.5rem,env(safe-area-inset-top))]">
        {children}
      </main>
      <SyncStatus />
      <TabBar tabs={TABS} />
    </>
  );
}
