import { createClient } from "@/lib/supabase/server";
import { Card, SectionTitle } from "@/components/ui";
import { AiButton, Bullets, type AiDraft } from "@/components/coach/ai";
import { isQueued, isStuck, QUEUED_NOTE } from "@/lib/ai/draft-state";
import type { CallPrep } from "@/lib/ai/tasks";

const LABEL: Record<string, string> = { weekly_follow_up: "Weekly follow-up", onboarding: "Onboarding call", assessment: "Assessment call", start: "Start call", hello: "Hello call" };

/** Calls often run past their slot: the prep stays up this long after the booked end. */
const AFTER_END_MS = 3 * 3600000;

/** The client's next call (within 2 days) and its AI prep, made the evening before. */
export default async function CallPrepCard({ clientId }: { clientId: string }) {
  const sb = createClient();
  const { data: b } = await sb
    .from("bookings")
    .select("id, call_type, starts_at, meet_link")
    .eq("client_id", clientId)
    .eq("status", "booked")
    .gt("ends_at", new Date(Date.now() - AFTER_END_MS).toISOString())
    .lt("starts_at", new Date(Date.now() + 48 * 3600000).toISOString())
    .order("starts_at")
    .limit(1)
    .maybeSingle();
  if (!b) return null;
  const { data: d } = await sb.from("ai_drafts").select("id, status, payload, error, created_at").eq("booking_id", b.id).eq("kind", "call_prep").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const draft = d as AiDraft<CallPrep> | null;
  const at = new Date(b.starts_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const p = draft?.status === "proposed" || draft?.status === "approved" ? draft.payload : null;

  return (
    <div id="call-prep" className="scroll-mt-4">
    <Card className="mb-4 border-l-4 border-l-navy">
      <SectionTitle aside={b.meet_link ? <a href={b.meet_link} target="_blank" rel="noreferrer" className="text-sm font-medium text-navy">Meet</a> : undefined}>
        Call prep · {LABEL[b.call_type] ?? b.call_type} · {at}
      </SectionTitle>
      {p ? (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-2 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <span>{p.headline}</span>
            <span className="shrink-0 text-xs font-medium text-navy group-open:hidden">Open prep</span>
          </summary>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {([
              ["Since the last call", p.since_last_call],
              ["Wins to mention", p.wins],
              ["Concerns", p.concerns],
              ["Ask", p.ask],
              ["Decide", p.decide],
            ] as [string, string[]][])
              .filter(([, v]) => v.length)
              .map(([k, v]) => (
                <div key={k}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{k}</p>
                  <Bullets items={v} />
                </div>
              ))}
          </div>
          <div className="mt-3"><AiButton body={{ kind: "call_prep", bookingId: b.id }} label="Refresh prep" variant="link" /></div>
        </details>
      ) : draft?.status === "running" && !isStuck(draft) ? (
        <p className="text-sm text-muted">{isQueued(draft) ? QUEUED_NOTE : "Claude is preparing this call. Refresh in a minute."}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {draft?.status === "failed" && <p className="text-sm text-red-700">Prep failed: {draft.error}</p>}
          <p className="text-sm text-muted">Prep is made automatically about 14 hours before the call. You can make it now.</p>
          <AiButton body={{ kind: "call_prep", bookingId: b.id }} label="Prepare now" />
        </div>
      )}
    </Card>
    </div>
  );
}
