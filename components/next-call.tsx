import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

const LABELS: Record<string, string> = { weekly_follow_up: "Weekly follow-up", onboarding: "Onboarding call", assessment: "Assessment call", start: "Start call", hello: "Hello call" };

// The client's next booked call, or a link to book one.
export default async function NextCall({ clientId, timeZone, showBookLink = true }: { clientId: string; timeZone: string; showBookLink?: boolean }) {
  const { data } = await createClient()
    .from("bookings")
    .select("id, call_type, starts_at, meet_link")
    .eq("client_id", clientId)
    .eq("status", "booked")
    .gt("ends_at", new Date().toISOString())
    .order("starts_at")
    .limit(1)
    .maybeSingle();
  if (!data) {
    if (!showBookLink) return null;
    return (
      <Link href="/book" className="flex items-center justify-between rounded-2xl border border-line bg-white p-4">
        <span>
          <span className="block font-semibold text-ink">Calls with Chirag</span>
          <span className="block text-sm text-muted">Book your next call</span>
        </span>
        <span className="text-navy">→</span>
      </Link>
    );
  }
  const when = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(data.starts_at));
  const soon = Date.parse(data.starts_at) - Date.now() < 15 * 60000;
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Next call</p>
          <p className="mt-0.5 font-semibold text-ink">{LABELS[data.call_type] ?? "Call"} · {when}</p>
        </div>
        <Link href="/book" className="shrink-0 text-sm font-medium text-navy">
          Change
        </Link>
      </div>
      {data.meet_link && (
        <a href={data.meet_link} target="_blank" rel="noreferrer" className={`mt-2 inline-block rounded-lg px-3 py-1.5 text-sm font-medium ${soon ? "bg-navy text-white" : "border border-navy text-navy"}`}>
          Join Google Meet
        </a>
      )}
    </div>
  );
}
