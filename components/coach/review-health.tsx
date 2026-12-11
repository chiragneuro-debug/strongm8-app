"use client";

import { useSave } from "@/components/coach/client-forms";
import { niceDate } from "@/lib/dates";

export type HealthItem = { id: string; condition: string; status: string; programming_notes: string | null; last_confirmed: string | null };

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

/**
 * Step 8 of the phase review: each open health entry is confirmed as still
 * right (one tap), or edited under Health & notes.
 */
export default function ReviewHealth({ items }: { items: HealthItem[] }) {
  const { busy, error, run } = useSave();
  if (!items.length) return <p className="text-sm text-muted">Nothing on the health register.</p>;
  return (
    <>
      <ul className="flex flex-col divide-y divide-line">
        {items.map((r) => {
          const fresh = !!r.last_confirmed && r.last_confirmed >= daysAgo(7);
          return (
            <li key={r.id} className="flex items-start justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-ink">
                  {r.condition} <span className={`ml-1 text-xs font-medium ${r.status === "Active" ? "text-[#9A5419]" : "text-muted"}`}>{r.status}</span>
                </p>
                {r.programming_notes && <p className="text-ink/80">{r.programming_notes}</p>}
                <p className="text-xs text-muted">{r.last_confirmed ? `Confirmed ${niceDate(r.last_confirmed, { weekday: false })}` : "Never confirmed"}</p>
              </div>
              {fresh ? (
                <span className="shrink-0 rounded-full bg-done-tint px-2 py-0.5 text-xs font-medium text-done">Confirmed</span>
              ) : (
                <button
                  disabled={busy}
                  onClick={() => run((sb) => sb.from("health_restrictions").update({ last_confirmed: today() }).eq("id", r.id))}
                  className="shrink-0 rounded-lg border border-navy px-2.5 py-1 text-xs font-medium text-navy disabled:opacity-40"
                >
                  Still right
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
    </>
  );
}
