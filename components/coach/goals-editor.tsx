"use client";

import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui";
import { GoalBar } from "@/components/progress/goal-bars";
import { input, label, SaveRow, useSave } from "@/components/coach/client-forms";
import { METRICS, type Goal, type GoalMetric, type GoalOptions, type GoalView } from "@/lib/goals";

const today = () => new Date().toISOString().slice(0, 10);
const MAX_ACTIVE = 3;

/** The coach's goals: at most three live, each measured, each reviewed every 4 weeks. */
export default function GoalsEditor({ clientId, views, options }: { clientId: string; views: GoalView[]; options: GoalOptions }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const { busy, error, run } = useSave();
  const live = views.filter((v) => !v.goal.closed_on && !v.goal.outcome);
  const measured = live.filter((v) => v.goal.metric);
  const old = live.filter((v) => !v.goal.metric);
  const closed = views.filter((v) => v.goal.closed_on || v.goal.outcome);
  const nextOrder = Math.max(0, ...views.map((v) => v.goal.order_index ?? 0)) + 1;

  const close = (g: Goal, outcome: "met" | "dropped" | "replaced") =>
    run((sb) => sb.from("goal_entries").update({ outcome, closed_on: today(), reviewed_on: today(), ...(outcome === "met" ? { status: "Met" } : {}) }).eq("id", g.id));
  const reviewed = (g: Goal) => run((sb) => sb.from("goal_entries").update({ reviewed_on: today() }).eq("id", g.id));

  const row = (v: GoalView) =>
    editing === v.goal.id ? (
      <li key={v.goal.id} className="py-3">
        <GoalForm clientId={clientId} goal={v.goal} options={options} order={nextOrder} onDone={() => setEditing(null)} />
      </li>
    ) : (
      <li key={v.goal.id} className="py-3">
        <GoalBar v={v} coach />
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium">
          <button onClick={() => setEditing(v.goal.id)} className="text-navy">{v.goal.metric ? "Edit" : "Add a measure"}</button>
          {v.goal.metric && v.reviewDue && <button disabled={busy} onClick={() => reviewed(v.goal)} className="text-navy">Still right: mark reviewed</button>}
          <button disabled={busy} onClick={() => close(v.goal, "met")} className="text-done">Met</button>
          <button disabled={busy} onClick={() => close(v.goal, "replaced")} className="text-muted">Replaced</button>
          <button disabled={busy} onClick={() => close(v.goal, "dropped")} className="text-muted">Dropped</button>
        </div>
      </li>
    );

  return (
    <Card>
      <SectionTitle aside={editing === null && <button onClick={() => setEditing("new")} className="text-sm font-medium text-navy">Add</button>}>Goals</SectionTitle>
      {measured.length > MAX_ACTIVE && (
        <p className="mb-2 rounded-lg bg-amber-tint px-3 py-2 text-xs text-[#9A5419]">{measured.length} live goals. Three or fewer keeps the focus: close or replace the rest.</p>
      )}
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      <ul className="flex flex-col divide-y divide-line">
        {measured.map(row)}
        {measured.length === 0 && editing !== "new" && <li className="py-2 text-sm text-muted">No measured goals yet.</li>}
      </ul>
      {editing === "new" && <GoalForm clientId={clientId} options={options} order={nextOrder} onDone={() => setEditing(null)} />}

      {old.length > 0 && (
        <details className="group mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer list-none text-sm font-medium text-[#9A5419]">
            {old.length} old goal{old.length === 1 ? "" : "s"} with no measure
            <span className="ml-1 text-xs font-normal text-muted group-open:hidden">(show)</span>
          </summary>
          <p className="mt-1 text-xs text-muted">From onboarding or imported notes. Give each a measure, or close it.{measured.length > 0 ? " The client no longer sees these." : ""}</p>
          <ul className="flex flex-col divide-y divide-line">{old.map(row)}</ul>
        </details>
      )}
      {closed.length > 0 && (
        <details className="group mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer list-none text-sm font-medium text-navy">
            {closed.length} closed goal{closed.length === 1 ? "" : "s"}
          </summary>
          <ul className="mt-1 flex flex-col divide-y divide-line">
            {closed.map((v) => (
              <li key={v.goal.id} className="py-2.5">
                <GoalBar v={v} coach />
                <button
                  disabled={busy}
                  onClick={() => run((sb) => sb.from("goal_entries").update({ outcome: null, closed_on: null, ...(v.goal.status === "Met" ? { status: "In progress" } : {}) }).eq("id", v.goal.id))}
                  className="mt-1 text-xs font-medium text-navy"
                >
                  Reopen
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

function GoalForm({ clientId, goal, options, order, onDone }: { clientId: string; goal?: Goal; options: GoalOptions; order: number; onDone: () => void }) {
  const [v, setV] = useState({
    description: goal?.description ?? "",
    metric: (goal?.metric ?? "weight") as GoalMetric,
    metric_ref: goal?.metric_ref ?? "",
    start_value: goal?.start_value?.toString() ?? (goal ? "" : options.weight?.toString() ?? ""),
    target_num: goal?.target_num?.toString() ?? "",
    unit: goal?.unit ?? (goal ? "" : options.unit),
    start_date: goal?.start_date ?? today(),
    due_date: goal?.due_date ?? "",
  });
  const { busy, error, saved, run } = useSave();

  // Picking a measure fills in today's value and unit, ready to edit
  function pick(metric: GoalMetric, ref = "") {
    const now =
      metric === "weight" ? { value: options.weight, unit: options.unit }
      : metric === "body_fat" ? { value: options.body_fat, unit: "%" }
      : metric === "lean_mass" ? { value: options.lean_mass?.value ?? null, unit: options.lean_mass?.unit ?? "kg" }
      : metric === "workouts" ? { value: null, unit: "%" }
      : metric === "lift" ? { value: options.lifts.find((l) => l.name === ref)?.value ?? null, unit: options.unit }
      : metric === "test" ? { value: options.tests.find((t) => t.name === ref)?.value ?? null, unit: options.tests.find((t) => t.name === ref)?.unit ?? "" }
      : { value: null, unit: "" };
    setV((x) => ({ ...x, metric, metric_ref: ref, start_value: now.value != null ? String(now.value) : "", unit: now.unit ?? "" }));
  }
  const refs = v.metric === "lift" ? options.lifts.map((l) => l.name) : v.metric === "test" ? options.tests.map((t) => t.name) : [];
  const numbers = v.metric !== "manual";
  const n = (x: string) => (x.trim() === "" || Number.isNaN(Number(x)) ? null : Number(x));

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const row = {
          description: v.description.trim(),
          metric: v.metric,
          metric_ref: refs.length ? v.metric_ref || null : null,
          start_value: numbers && v.metric !== "workouts" ? n(v.start_value) : null,
          target_num: numbers ? n(v.target_num) : null,
          unit: numbers ? v.unit || null : null,
          start_date: v.start_date || null,
          due_date: v.due_date || null,
          reviewed_on: today(),
        };
        const ok = await run((sb) => (goal ? sb.from("goal_entries").update(row).eq("id", goal.id) : sb.from("goal_entries").insert({ ...row, client_id: clientId, status: "In progress", order_index: order })));
        if (ok) onDone();
      }}
      className="mt-2 flex flex-col gap-3 rounded-xl bg-paper p-3"
    >
      <label className={label}>
        Goal (the client reads this)
        <input className={input} required value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder="Reach 64 kg by the late-January scan" />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={label}>
          Measured by
          <select className={input} value={v.metric} onChange={(e) => pick(e.target.value as GoalMetric)}>
            {METRICS.map(([k, name]) => (
              <option key={k} value={k}>{name}</option>
            ))}
          </select>
        </label>
        {(v.metric === "lift" || v.metric === "test") && (
          <label className={label}>
            {v.metric === "lift" ? "Exercise" : "Test"}
            <select className={input} required value={v.metric_ref} onChange={(e) => pick(v.metric, e.target.value)}>
              <option value="">Choose…</option>
              {v.metric_ref && !refs.includes(v.metric_ref) && <option>{v.metric_ref}</option>}
              {refs.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {numbers && (
        <div className="grid grid-cols-3 gap-2">
          {v.metric !== "workouts" && (
            <label className={label}>
              Start
              <input className={input} inputMode="decimal" value={v.start_value} onChange={(e) => setV({ ...v, start_value: e.target.value })} />
            </label>
          )}
          <label className={label}>
            Target
            <input className={input} inputMode="decimal" required value={v.target_num} onChange={(e) => setV({ ...v, target_num: e.target.value })} />
          </label>
          <label className={label}>
            Unit
            <input className={input} value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} />
          </label>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className={label}>
          Set on
          <input className={input} type="date" value={v.start_date} onChange={(e) => setV({ ...v, start_date: e.target.value })} />
        </label>
        <label className={label}>
          Due
          <input className={input} type="date" value={v.due_date} onChange={(e) => setV({ ...v, due_date: e.target.value })} />
        </label>
      </div>
      {v.metric === "manual" && <p className="text-xs text-muted">No bar for this one: you mark it met, replaced or dropped yourself.</p>}
      <SaveRow busy={busy} error={error} saved={saved} onCancel={onDone} />
    </form>
  );
}
