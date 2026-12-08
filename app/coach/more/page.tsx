import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import PushSetup from "@/components/push-setup";
import SignOutButton from "@/components/sign-out-button";
import CapacityCard from "@/components/coach/capacity-card";
import { capacityCheck } from "@/lib/capacity";

export const dynamic = "force-dynamic";

// Phone only: the pages that don't fit in the bottom bar
export default async function MorePage() {
  const viewer = await requireCoach();
  const sb = createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ count: leads }, { count: feedback }, { count: overdue }, capacity] = await Promise.all([
    sb.from("waitlist_leads").select("id", { count: "exact", head: true }).eq("status", "new"),
    sb.from("app_feedback").select("id", { count: "exact", head: true }),
    sb.from("clients").select("id", { count: "exact", head: true }).eq("status", "active").lt("paid_till", today),
    capacityCheck(today),
  ]);
  const items: { href: string; label: string; note: string; badge?: number }[] = [
    { href: "/coach/ai", label: "Ask AI", note: "Ask about any client; it can change drafts for you" },
    { href: "/coach/programs", label: "Plans", note: "Every client's live week, drafts and what's next" },
    { href: "/coach/library", label: "Exercise library", note: "Every exercise: pattern, equipment, video. Edit or add" },
    { href: "/coach/waitlist", label: "Waitlist", note: leads ? `${leads} waiting` : "No one waiting", badge: leads ?? 0 },
    { href: "/coach/payments", label: "Payments", note: overdue ? `${overdue} overdue` : "Everyone paid up", badge: overdue ?? 0 },
    { href: "/coach/finances", label: "Finances", note: "Invoices, expenses, income vs spending" },
    { href: "/coach/notifications", label: "Notifications log", note: "What the app sent clients, and whether it got through" },
    { href: "/coach/app-feedback", label: "App feedback", note: `${feedback ?? 0} response${feedback === 1 ? "" : "s"}` },
  ];
  return (
    <>
      <PageHeader title="More" eyebrow={`Coach · ${viewer.coach.name}`} />
      <div className="flex flex-col gap-4">
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {items.map((i) => (
              <li key={i.href}>
                <Link href={i.href} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div>
                    <p className="font-semibold text-ink">{i.label}</p>
                    <p className="text-sm text-muted">{i.note}</p>
                  </div>
                  <span className="flex items-center gap-2">
                    {!!i.badge && <span className="rounded-full bg-amber px-2 text-xs font-bold leading-5 text-white">{i.badge}</span>}
                    <span className="text-muted">›</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <CapacityCard c={capacity} />
        <Card>
          <SectionTitle>Notifications on this phone</SectionTitle>
          <PushSetup />
        </Card>
        <Card>
          <SectionTitle>Previews</SectionTitle>
          <div className="flex flex-col gap-2 text-sm">
            <Link href="/coach/tour-preview" className="font-medium text-navy">Client welcome tour →</Link>
            <Link href="/coach/guide-preview" className="font-medium text-navy">Onboarding guide →</Link>
          </div>
        </Card>
        <SignOutButton />
      </div>
    </>
  );
}
