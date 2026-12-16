// Links to the assessment results Chirag has shared (migration 0058). Renders nothing before then.

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function SharedAssessmentLinks({ clientId, className = "" }: { clientId: string; className?: string }) {
  const { data, error } = await createClient().from("assessments").select("number, data_entry_date, shared_at").eq("client_id", clientId).not("shared_at", "is", null).order("number", { ascending: false });
  if (error || !data?.length) return null;
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {data.map((a) => (
        <Link key={a.number} href={`/progress/assessment/${a.number}`} className="block rounded-2xl border border-line bg-white px-4 py-3">
          <p className="text-sm font-semibold text-ink">{a.number === 1 ? "Your starting point" : `Retest results (Assessment #${a.number})`}</p>
          <p className="text-sm text-muted">Your results against the norms, your plan and nutrition targets{a.data_entry_date ? `, ${new Date(a.data_entry_date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}.</p>
          <p className="mt-1 text-sm font-medium text-navy">Open →</p>
        </Link>
      ))}
    </div>
  );
}
