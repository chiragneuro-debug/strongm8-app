"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { recordManualPayment, setBillingMode, setPayerContacts, undoManualPayment } from "@/app/actions/manual-billing";

export type ManualClient = { id: string; name: string; currency: string; paidTill: string | null; payers: string[]; price: number | null; nextFrom: string; overdue: boolean; label: string };

const input = "w-full rounded-lg border border-line px-2 py-1.5 text-base outline-none focus:border-navy";
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function RecordForm({ c, today, done }: { c: ManualClient; today: string; done: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState(c.price != null ? String(c.price / 100) : "");
  const [weeks, setWeeks] = useState(1);
  const [paidOn, setPaidOn] = useState(today);
  const [from, setFrom] = useState(c.nextFrom);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(from) ? addDays(from, weeks * 7 - 1) : null;
  return (
    <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-paper p-3 text-sm">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Amount ({c.currency})
        <input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Weeks paid for
        <input className={input} type="number" min={1} max={12} value={weeks} onChange={(e) => setWeeks(Math.max(1, Number(e.target.value) || 1))} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Paid on
        <input className={input} type="date" max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Covers from
        <input className={input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-xs text-muted">
        Note (optional, e.g. UPI reference)
        <input className={input} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {to && <p className="col-span-2 text-xs text-ink/80">Paid till becomes <b>{nice(to)}</b>.</p>}
      {err && <p className="col-span-2 text-xs text-red-700">{err}</p>}
      <div className="col-span-2 flex gap-2">
        <button
          disabled={busy}
          className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await recordManualPayment({ clientId: c.id, amount, weeks, paidOn, coversFrom: from, note });
              done();
              router.refresh();
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Save payment"}
        </button>
        <button className="px-2 text-sm text-muted" onClick={done}>Cancel</button>
      </div>
    </div>
  );
}

function PayersForm({ c }: { c: ManualClient }) {
  const router = useRouter();
  const [val, setVal] = useState(c.payers.join(", "));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="mt-2 flex flex-col gap-1 rounded-xl bg-paper p-3 text-sm">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Also paid by (phone or email, comma between)
        <input className={input} value={val} placeholder="+91 98xxx xxxxx" onChange={(e) => setVal(e.target.value)} />
      </label>
      <p className="text-xs text-muted">Razorpay payments from these, or from {c.name.split(" ")[0]}&apos;s own phone or email, are recorded here automatically.</p>
      <div className="flex items-center gap-3">
        <button
          disabled={busy || val === c.payers.join(", ")}
          className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink disabled:opacity-50"
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              const { found } = await setPayerContacts(c.id, val);
              setMsg({ ok: true, text: found ? `Saved. Found and recorded ${found} earlier payment${found > 1 ? "s" : ""}.` : "Saved." });
              router.refresh();
            } catch (e) {
              setMsg({ ok: false, text: (e as Error).message });
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Save payers"}
        </button>
        {msg && <span className={`text-xs ${msg.ok ? "text-muted" : "text-red-700"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}

export function ManualUpiPanel({ clients, others, today }: { clients: ManualClient[]; others: { id: string; name: string }[]; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [add, setAdd] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const mode = async (id: string, m: "razorpay" | "manual") => {
    setErr(null);
    try {
      await setBillingMode(id, m);
      setAdd("");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      {clients.length === 0 ? (
        <p className="text-sm text-muted">Nobody pays by UPI by hand right now.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {clients.map((c) => (
            <li key={c.id} className="py-2.5 text-sm first:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-ink">{c.name}</span>
                <span className="flex items-center gap-3">
                  <span className={c.overdue ? "text-[#9A5419]" : "text-muted"}>{c.label}</span>
                  {open !== c.id && (
                    <button className="rounded-lg bg-navy px-3 py-1.5 text-xs font-medium text-white" onClick={() => setOpen(c.id)}>
                      Record payment
                    </button>
                  )}
                </span>
              </div>
              {open !== c.id && c.payers.length > 0 && <p className="mt-0.5 text-xs text-muted">Also paid by {c.payers.join(", ")}</p>}
              {open === c.id && <RecordForm c={c} today={today} done={() => setOpen(null)} />}
              {open === c.id && <PayersForm c={c} />}
              {open === c.id && (
                <button className="mt-1 text-xs text-muted underline" onClick={() => confirm(`Move ${c.name} back to Razorpay? Their old subscription's status will count again.`) && mode(c.id, "razorpay")}>
                  Move back to Razorpay
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-base" value={add} onChange={(e) => setAdd(e.target.value)}>
          <option value="">Add a client who pays by UPI…</option>
          {others.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
        <button disabled={!add} className="rounded-lg border border-line px-3 py-1.5 text-sm text-ink disabled:opacity-50" onClick={() => mode(add, "manual")}>
          Add
        </button>
      </div>
      <p className="text-xs text-muted">They see &quot;Paid by UPI to Chirag&quot; and their paid-till date, with no payment-failed prompts. Their plan goes on hold 2 weeks after paid-till, as for everyone.</p>
      {err && <p className="text-xs text-red-700">{err}</p>}
    </div>
  );
}

export function UndoManualPayment({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      className="text-xs text-muted underline disabled:opacity-50"
      onClick={async () => {
        if (!confirm("Remove this payment? Paid till steps back if it was the latest one.")) return;
        setBusy(true);
        try {
          await undoManualPayment(id);
          router.refresh();
        } catch (e) {
          alert((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      Remove
    </button>
  );
}
