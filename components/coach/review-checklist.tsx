"use client";

import { useState } from "react";
import { useSave } from "@/components/coach/client-forms";
import { TRENDS, TREND_LABEL, type Challenge } from "@/lib/challenges";

export type ReviewGoal = { id: string; description: string; verdict: string; note: string; done: boolean };
export type ReviewChallenge = { id: string; title: string; trend: Challenge["trend"]; hint: string | null; suggested: Challenge["trend"] | null; done: boolean };

const today = () => new Date().toISOString().slice(0, 10);
const select = "w-full rounded-md border border-line bg-white px-2 py-1 text-base md:text-sm";

/**
 * The forced part of the phase review: every live goal is kept or closed and
 * every open challenge gets a trend or is resolved. The next block can't be
 * saved until this has been done in the last week.
 */
export default function ReviewChecklist({ goals, challenges, part }: { goals: ReviewGoal[]; challenges: ReviewChallenge[]; /** One half on its own, as a step of the phase review */ part?: "goals" | "challenges" }) {
  const todo = { goals: goals.filter((g) => !g.done), challenges: challenges.filter((c) => !c.done) };
  // Challenges start on the trend the check-ins point to; goals start blank so each one is a decision
  const [pick, setPick] = useState<Record<string, string>>(() => Object.fromEntries(todo.challenges.filter((c) => c.suggested).map((c) => [c.id, c.suggested!])));
  const { busy, error, run } = useSave();
  const total = goals.length + challenges.length;
  const left = todo.goals.length + todo.challenges.length;
  if (!total) return null;
  if (!left)
    return (
      <p className="rounded-lg bg-done-tint px-3 py-2 text-xs text-done">
        {part === "goals"
          ? `Reviewed this week: ${goals.length} goal${goals.length === 1 ? "" : "s"}.`
          : part === "challenges"
            ? `Reviewed this week: ${challenges.length} challenge${challenges.length === 1 ? "" : "s"}.`
            : `Goals and challenges reviewed this week (${goals.length} goal${goals.length === 1 ? "" : "s"}, ${challenges.length} challenge${challenges.length === 1 ? "" : "s"}).`}
      </p>
    );
  const ready = [...todo.goals, ...todo.challenges].every((x) => pick[x.id]);

  async function save() {
    const day = today();
    await run(async (sb) => {
      for (const g of todo.goals) {
        const p = pick[g.id];
        const row = p === "keep" ? { reviewed_on: day } : { outcome: p, closed_on: day, reviewed_on: day, ...(p === "met" ? { status: "Met" } : {}) };
        const { error } = await sb.from("goal_entries").update(row).eq("id", g.id);
        if (error) return { error };
      }
      for (const c of todo.challenges) {
        const p = pick[c.id];
        const row = p === "resolved" ? { resolved_on: day, reviewed_on: day } : { trend: p, reviewed_on: day };
        const { error } = await sb.from("challenges").update(row).eq("id", c.id);
        if (error) return { error };
      }
      return { error: null };
    });
  }

  return (
    <div className={part ? "" : "rounded-xl border border-line p-3"}>
      {!part && <p className="text-xs font-semibold uppercase tracking-wide text-muted">First: goals and challenges</p>}
      <p className="mt-0.5 text-xs text-muted">Decide each one. The next phase&apos;s targets can&apos;t be saved until this is done.</p>
      <ul className="mt-2 flex flex-col gap-3 text-sm">
        {todo.goals.map((g) => (
          <li key={g.id}>
            <p className="line-clamp-2 text-ink">{g.description}</p>
            <p className="text-xs text-muted">
              <b className="font-semibold">{g.verdict}</b> · {g.note}
            </p>
            <select aria-label={`Decision for goal: ${g.description}`} className={`${select} mt-1`} value={pick[g.id] ?? ""} onChange={(e) => setPick({ ...pick, [g.id]: e.target.value })}>
              <option value="">Choose…</option>
              <option value="keep">Still right: keep</option>
              <option value="met">Met: close it</option>
              <option value="replaced">Replaced: close it</option>
              <option value="dropped">Dropped: close it</option>
            </select>
          </li>
        ))}
        {todo.challenges.map((c) => (
          <li key={c.id}>
            <p className="line-clamp-2 text-ink">{c.title}</p>
            <p className="text-xs text-muted">
              Was: {TREND_LABEL[c.trend].toLowerCase()}
              {c.hint ? ` · ${c.hint}` : ""}
            </p>
            <select aria-label={`Trend for challenge: ${c.title}`} className={`${select} mt-1`} value={pick[c.id] ?? ""} onChange={(e) => setPick({ ...pick, [c.id]: e.target.value })}>
              <option value="">Choose…</option>
              {TRENDS.map((t) => (
                <option key={t} value={t}>
                  {TREND_LABEL[t]}
                  {c.suggested === t ? " (from check-ins)" : ""}
                </option>
              ))}
              <option value="resolved">Resolved: close it</option>
            </select>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <button disabled={busy || !ready} onClick={save} className="mt-3 rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
        {busy ? "Saving…" : "Save these decisions"}
      </button>
      {!ready && <span className="ml-2 text-xs text-muted">{[...todo.goals, ...todo.challenges].filter((x) => !pick[x.id]).length} still to decide</span>}
    </div>
  );
}
