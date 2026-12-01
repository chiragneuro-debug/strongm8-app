"use client";

import { useState } from "react";
import { STATUSES, STATUS_LABEL } from "@/lib/status";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui";

const input = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy";
const label = "flex flex-col gap-1 text-xs font-semibold text-muted";

export default function NewClientForm() {
  const router = useRouter();
  const [v, setV] = useState({ name: "", email: "", training_status: "Intermediate", phase: "Hypertrophy", currency: "INR", timezone: "Asia/Kolkata", status: "active" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  return (
    <Card className="max-w-xl">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const { data, error } = await createClient()
            .from("clients")
            .insert({ ...v, email: v.email.trim().toLowerCase(), start_date: new Date().toISOString().slice(0, 10) })
            .select("id")
            .single();
          setBusy(false);
          if (error) return setError(error.message.includes("clients_email_unique") ? "A client with that email already exists." : error.message);
          router.push(`/coach/clients/${data.id}?tab=program`);
        }}
        className="flex flex-col gap-3"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Name<input className={input} required value={v.name} onChange={set("name")} /></label>
          <label className={label}>Email they&apos;ll sign in with<input className={input} type="email" required value={v.email} onChange={set("email")} /></label>
          <label className={label}>Training status
            <select className={input} value={v.training_status} onChange={set("training_status")}>{["Beginner", "Intermediate", "Advanced"].map((x) => <option key={x}>{x}</option>)}</select>
          </label>
          <label className={label}>Phase
            <select className={input} value={v.phase} onChange={set("phase")}>{["Muscular Endurance", "Hypertrophy", "Strength", "Power", "Rehab", "Maintenance"].map((x) => <option key={x}>{x}</option>)}</select>
          </label>
          <label className={label}>Status
            <select className={input} value={v.status} onChange={set("status")}>{STATUSES.map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}</select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>Currency
              <select className={input} value={v.currency} onChange={set("currency")}>{["INR", "CAD", "USD", "GBP", "EUR", "HKD"].map((x) => <option key={x}>{x}</option>)}</select>
            </label>
            <label className={label}>Timezone
              <select className={input} value={v.timezone} onChange={set("timezone")}>
                {["Asia/Kolkata", "America/Toronto", "America/Vancouver", "America/New_York", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Hong_Kong", "Asia/Dubai", "Asia/Singapore", "Australia/Sydney"].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
        </div>
        <p className="text-xs text-muted">Once added, they can sign in at app.strongm8.com with this email (Google or email link). They&apos;ll see nothing until you publish a week.</p>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button disabled={busy} className="self-end rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? "Adding…" : "Add client"}</button>
      </form>
    </Card>
  );
}
