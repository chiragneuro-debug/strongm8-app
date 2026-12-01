"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addPrices, linkSubscription, syncRazorpay, type Unmatched } from "@/app/actions/billing";

const btn = "rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50";

export function SyncPanel({ clients }: { clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [unmatched, setUnmatched] = useState<Unmatched[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});

  async function sync() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await syncRazorpay();
      setUnmatched(r.unmatched);
      setMsg(`Linked ${r.linked} subscription${r.linked === 1 ? "" : "s"} to ${r.clients} client${r.clients === 1 ? "" : "s"}.${r.unmatched.length ? ` ${r.unmatched.length} active one${r.unmatched.length === 1 ? "" : "s"} didn't match a client email:` : ""}`);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function link(id: string) {
    if (!pick[id]) return;
    try {
      await linkSubscription(id, pick[id]);
      setUnmatched((u) => u.filter((x) => x.id !== id));
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink/80">Payments update by themselves from Razorpay. Sync once to link existing subscriptions, or if something looks out of date.</p>
        <button onClick={sync} disabled={busy} className={btn}>{busy ? "Syncing…" : "Sync with Razorpay"}</button>
      </div>
      {msg && <p className="mt-3 text-sm text-ink">{msg}</p>}
      {unmatched.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2 text-sm">
          {unmatched.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-[12rem] text-ink">{u.email || "No email on this subscription"} <span className="text-muted">({u.status}{u.method ? `, ${u.method}` : ""})</span><span className="block font-mono text-[11px] text-muted">{u.id}</span></span>
              <select className="rounded-lg border border-line px-2 py-1.5" value={pick[u.id] ?? ""} onChange={(e) => setPick({ ...pick, [u.id]: e.target.value })}>
                <option value="">Link to…</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button onClick={() => link(u.id)} disabled={!pick[u.id]} className="text-sm font-medium text-navy disabled:text-muted">Link</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PriceForm({ currencies }: { currencies: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return <button onClick={() => setOpen(true)} className="mt-3 text-sm font-medium text-navy">+ Add a price change</button>;
  return (
    <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
      <label className="flex items-center gap-3 text-sm">
        <span className="font-medium text-ink">From</span>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-line px-2 py-1.5" />
      </label>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {currencies.map((c) => (
          <label key={c} className="flex flex-col gap-1 text-xs font-semibold text-muted">
            {c}
            <input inputMode="decimal" value={amounts[c] ?? ""} onChange={(e) => setAmounts({ ...amounts, [c]: e.target.value })} className="rounded-lg border border-line px-2 py-1.5 text-base text-ink" />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">Weekly amounts. Card clients move automatically at their first renewal on or after this date; UPI clients are asked to approve it 3 weeks before.</p>
      {msg && <p className="text-sm text-[#9A5419]">{msg}</p>}
      <div className="flex gap-3">
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              await addPrices(date, amounts);
              setOpen(false);
              router.refresh();
            } catch (e) {
              setMsg((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
          className={btn}
        >
          Save prices
        </button>
        <button onClick={() => setOpen(false)} className="text-sm text-muted">Cancel</button>
      </div>
    </div>
  );
}
