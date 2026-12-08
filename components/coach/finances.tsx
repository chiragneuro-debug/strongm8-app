"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteExpense, saveExpense, setBillingState, type ExpenseInput } from "@/app/actions/finances";
import { EXPENSE_CATEGORIES, INDIAN_STATES, inr, type Expense } from "@/lib/finances";

const input = "w-full rounded-lg border border-line bg-white px-2 py-1.5 text-base outline-none focus:border-navy";
const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function ExpenseForm({ start, today, onDone }: { start: Expense | null; today: string; onDone: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<ExpenseInput>({
    spentOn: start?.spent_on ?? today,
    company: start?.company ?? "",
    product: start?.product ?? "",
    cost: start ? String(start.cost) : "",
    cardFee: start?.card_fee ? String(start.card_fee) : "",
    category: start?.category ?? EXPENSE_CATEGORIES[0],
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof ExpenseInput) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const cats = EXPENSE_CATEGORIES.includes(f.category) ? EXPENSE_CATEGORIES : [f.category, ...EXPENSE_CATEGORIES];
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl bg-paper p-3 text-sm">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Date
        <input className={input} type="date" value={f.spentOn} onChange={set("spentOn")} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Category
        <select className={input} value={f.category} onChange={set("category")}>
          {cats.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Company
        <input className={input} value={f.company} onChange={set("company")} placeholder="e.g. Google" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        For
        <input className={input} value={f.product} onChange={set("product")} placeholder="e.g. Workspace" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Cost (₹)
        <input className={input} inputMode="decimal" value={f.cost} onChange={set("cost")} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Intl card fee (₹)
        <input className={input} inputMode="decimal" value={f.cardFee} onChange={set("cardFee")} placeholder="0" />
      </label>
      {err && <p className="col-span-2 text-xs text-red-700">{err}</p>}
      <div className="col-span-2 flex items-center gap-2">
        <button
          disabled={busy}
          className="rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await saveExpense(start?.id ?? null, f);
              onDone();
              router.refresh();
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : start ? "Save changes" : "Add expense"}
        </button>
        <button className="px-2 text-sm text-muted" onClick={onDone}>
          Cancel
        </button>
        {start && (
          <button
            disabled={busy}
            className="ml-auto px-2 text-sm text-red-700"
            onClick={async () => {
              if (!confirm(`Delete "${start.product}" (${inr(Number(start.cost))})?`)) return;
              setBusy(true);
              try {
                await deleteExpense(start.id);
                onDone();
                router.refresh();
              } catch (e) {
                setErr((e as Error).message);
                setBusy(false);
              }
            }}
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

export function ExpensesPanel({ expenses, today }: { expenses: Expense[]; today: string }) {
  const [open, setOpen] = useState<string | null>(null); // "new" or an expense id
  const [all, setAll] = useState(false);
  const shown = all ? expenses : expenses.slice(0, 15);
  return (
    <div className="flex flex-col gap-3">
      {open === "new" ? (
        <ExpenseForm start={null} today={today} onDone={() => setOpen(null)} />
      ) : (
        <button className="self-start rounded-xl bg-navy px-4 py-2 text-sm font-medium text-white" onClick={() => setOpen("new")}>
          + Add expense
        </button>
      )}
      {expenses.length ? (
        <ul className="divide-y divide-line">
          {shown.map((e) =>
            open === e.id ? (
              <li key={e.id} className="py-2">
                <ExpenseForm start={e} today={today} onDone={() => setOpen(null)} />
              </li>
            ) : (
              <li key={e.id}>
                <button className="flex w-full items-start justify-between gap-3 py-2 text-left" onClick={() => setOpen(e.id)}>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{[e.company, e.product].filter(Boolean).join(" · ")}</p>
                    <p className="text-xs text-muted">
                      {nice(e.spent_on)} · {e.category}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold tabular-nums text-ink">{inr(Number(e.cost) + Number(e.card_fee))}</p>
                    {Number(e.card_fee) > 0 && <p className="text-xs text-muted">incl. {inr(Number(e.card_fee))} fee</p>}
                  </div>
                </button>
              </li>
            )
          )}
        </ul>
      ) : (
        <p className="text-sm text-muted">No expenses this year yet.</p>
      )}
      {expenses.length > 15 && (
        <button className="self-start text-sm font-medium text-navy" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${expenses.length}`}
        </button>
      )}
    </div>
  );
}

const ABROAD = ["US", "UK", "Canada", "Hong Kong", "Switzerland"];

function StateRow({ c }: { c: { id: string; name: string; currency: string } }) {
  const router = useRouter();
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
          {c.name} <span className="text-xs font-normal text-muted">{c.currency}</span>
        </span>
        <select className={`${input} w-40 shrink-0 text-sm`} value={v} onChange={(e) => setV(e.target.value)}>
          <option value="">Pick…</option>
          <optgroup label="India">
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </optgroup>
          <optgroup label="Abroad">
            {ABROAD.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </optgroup>
        </select>
        <button
          disabled={!v || busy}
          className="shrink-0 rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await setBillingState(c.id, v);
              router.refresh();
            } catch (e) {
              setErr((e as Error).message);
              setBusy(false);
            }
          }}
        >
          {busy ? "…" : "Save"}
        </button>
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
    </li>
  );
}

export function StateFix({ clients }: { clients: { id: string; name: string; currency: string }[] }) {
  return (
    <ul className="divide-y divide-line">
      {clients.map((c) => (
        <StateRow key={c.id} c={c} />
      ))}
    </ul>
  );
}
