import { createAdminClient } from "@/lib/supabase/admin";
import { pausesOf } from "@/lib/pause-server";
import { allowance, canReactivate, MAX_PAUSES } from "@/lib/pause";
import { niceDate } from "@/lib/dates";
import ReactivateControl from "./reactivate-control";

/** Coach client page: the client's breaks (on one now, allowance used, or Reactivate after a lapsed one). */
export default async function BreakInfo({ clientId, name, status }: { clientId: string; name: string; status: string }) {
  const admin = createAdminClient();
  if (!admin) return null;
  const pauses = await pausesOf(admin, clientId).catch(() => []);
  if (!pauses.length) return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const first = name.trim().split(/\s+/)[0];
  const open = pauses.find((p) => !p.ended_on);
  const a = allowance(pauses, today);
  const re = canReactivate(pauses, status, today);
  const used = `${a.pausesUsed} of ${MAX_PAUSES} self-breaks used in the last 12 months (${a.daysUsed} days)`;

  if (open?.by_client && open.last_day)
    return (
      <p className="mb-4 rounded-xl bg-amber-tint px-4 py-2.5 text-sm text-ink">
        <b>On a break</b> since {niceDate(open.started_on)}. Must restart by <b>{niceDate(open.last_day)}</b> or coaching ends automatically. {used}.
      </p>
    );
  if (re)
    return (
      <div className="mb-4 rounded-xl bg-paper px-4 py-2.5 text-sm text-ink">
        {re.open ? (
          <>
            <p>
              {first}&apos;s coaching ended after a break. You can reactivate them until <b>{niceDate(re.until)}</b>. They&apos;ll need to subscribe again in the app.
            </p>
            <ReactivateControl clientId={clientId} first={first} />
          </>
        ) : (
          <p>{first}&apos;s coaching ended after a break more than 4 weeks ago ({niceDate(re.until)} was the last day to reactivate), so they need to go through onboarding again.</p>
        )}
      </div>
    );
  if (status === "active" && a.pausesUsed > 0) return <p className="-mt-2 mb-4 text-xs text-muted">{used}.</p>;
  return null;
}
