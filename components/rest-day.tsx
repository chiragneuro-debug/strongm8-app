"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// Rest days the client chooses: one day (Today) or a weekday every week (Me).

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Today: take today off, or put the plan back if it was taken off. */
export function RestToday({ clientId, today, resting }: { clientId: string; today: string; resting: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setErr(null);
    const sb = createClient();
    const { error } = resting
      ? await sb.from("rest_days").delete().eq("client_id", clientId).eq("rest_date", today)
      : await sb.from("rest_days").insert({ client_id: clientId, rest_date: today });
    setBusy(false);
    if (error) return setErr(error.message);
    router.refresh();
  }

  return (
    <div className="text-center">
      <button disabled={busy} onClick={go} className="text-sm font-medium text-navy underline underline-offset-2 disabled:opacity-50">
        {resting ? "Actually, I'll train today" : "Make today a rest day"}
      </button>
      {err && <p className="mt-1 text-sm text-red-700">{err}</p>}
    </div>
  );
}

/** Me: the weekdays that are always rest days. */
export function RestWeekdays({ clientId, initial }: { clientId: string; initial: number[] }) {
  const router = useRouter();
  const [days, setDays] = useState(initial);
  const [err, setErr] = useState<string | null>(null);

  async function toggle(d: number) {
    const on = days.includes(d);
    setDays(on ? days.filter((x) => x !== d) : [...days, d]);
    setErr(null);
    const sb = createClient();
    const { error } = on
      ? await sb.from("rest_days").delete().eq("client_id", clientId).eq("weekday", d)
      : await sb.from("rest_days").insert({ client_id: clientId, weekday: d });
    if (error) {
      setDays(initial);
      return setErr(error.message);
    }
    router.refresh();
  }

  return (
    <div>
      <div className="mt-3 flex gap-1.5">
        {NAMES.map((n, i) => {
          const on = days.includes(i + 1);
          return (
            <button
              key={n}
              onClick={() => toggle(i + 1)}
              aria-pressed={on}
              className={`flex-1 rounded-lg border py-2 text-sm font-medium ${on ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"}`}
            >
              {n}
            </button>
          );
        })}
      </div>
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}
