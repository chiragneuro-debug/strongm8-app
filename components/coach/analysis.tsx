import { MUSCLES, workingSetsTable } from "@/lib/muscles";
import { Card, SectionTitle } from "@/components/ui";

type Ex = { id: string; pattern: string | null; exercise_name: string; prescribed_sets: number | null; order_index: number };
type SessionRow = { id: string; week_id: string; label: string; order_index: number; exercise_prescriptions: Ex[] };
type Week = { id: string; week_number: number; status: string };
type Set = { exercise_prescription_id: string; reps_logged: number | null; weight_logged: number | null; weight_unit: "kg" | "lb"; duration_seconds: number | null };

// Volume load of one logged set: reps × weight (kg); bodyweight → reps; holds → seconds
function setVolume(s: Set) {
  const amount = s.duration_seconds ?? s.reps_logged ?? 0;
  if (s.weight_logged == null || s.weight_logged === 0) return amount;
  const kg = s.weight_unit === "lb" ? s.weight_logged * 0.4536 : s.weight_logged;
  return amount * kg;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function Analysis({
  weeks, sessions, sets, machineOf = {},
}: {
  weeks: Week[]; sessions: SessionRow[];
  /** as they count: a logged pair halved, body weight on pull-ups (lib/logged-weight.ts) */
  sets: Set[];
  /** prescription id → the machine it was logged on: a week is compared only with one on the same machine */
  machineOf?: Record<string, number>;
}) {
  const ordered = [...weeks].sort((a, b) => a.week_number - b.week_number);
  const weekNum = Object.fromEntries(ordered.map((w) => [w.id, w.week_number]));

  // --- Working sets per muscle (planned sets) ---
  const { rows, uncounted } = workingSetsTable(
    ordered.map((w) => ({
      week_number: w.week_number,
      exercises: sessions.filter((s) => s.week_id === w.id).flatMap((s) => s.exercise_prescriptions),
    }))
  );
  const missing = (() => {
    const nums = ordered.map((w) => w.week_number);
    const out: number[] = [];
    for (let n = nums[0]; n <= nums[nums.length - 1]; n++) if (!nums.includes(n)) out.push(n);
    return out;
  })();

  // --- Volume: same exercise vs the previous week it was logged ---
  const exWeek: Record<string, { week: number; session: string; name: string; order: number }> = {};
  for (const s of sessions) for (const e of s.exercise_prescriptions) exWeek[e.id] = { week: weekNum[s.week_id], session: s.label, name: e.exercise_name, order: s.order_index * 100 + e.order_index };
  const keyOf = (id: string, name: string) => `${name.trim().toLowerCase()} #${machineOf[id] ?? 0}`;
  const volume: Record<string, Record<number, number>> = {}; // name and machine → week → volume
  const everyWeek: Record<string, globalThis.Set<number>> = {}; // name → the weeks it was logged, on any machine
  for (const st of sets) {
    const meta = exWeek[st.exercise_prescription_id];
    if (!meta) continue;
    const key = keyOf(st.exercise_prescription_id, meta.name);
    (volume[key] ??= {})[meta.week] = (volume[key][meta.week] ?? 0) + setVolume(st);
    (everyWeek[meta.name.trim().toLowerCase()] ??= new globalThis.Set()).add(meta.week);
  }
  const loggedWeeks = Array.from(new Set(Object.values(volume).flatMap((v) => Object.keys(v).map(Number)))).sort((a, b) => a - b);
  const latest = loggedWeeks[loggedWeeks.length - 1];
  const latestWeek = ordered.find((w) => w.week_number === latest);
  const latestExercises = latestWeek
    ? sessions
        .filter((s) => s.week_id === latestWeek.id)
        .sort((a, b) => a.order_index - b.order_index)
        .flatMap((s) => [...s.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index).map((e) => ({ ...e, session: s.label })))
    : [];

  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-hidden p-0">
        <div className="border-b border-line px-4 py-3">
          <SectionTitle>Working sets per week (planned)</SectionTitle>
          <p className="-mt-2 text-xs text-muted">
            Fractional sets: squat/lunge 60/40 quads/glutes · hinge 60/40 glutes/hams · chest press 60/25/15 chest/front delts/triceps ·
            overhead press 50/25/25 front/side delts/triceps · pulldown 60/25/15 lats/biceps/upper back · rows 50/25/15/10 upper back/lats/rear delts/biceps ·
            isolation 100% · mobility not counted.
            {missing.length > 0 && <span className="text-[#9A5419]"> Missing week numbers: {missing.join(", ")}.</span>}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-paper text-xs text-muted">
              <tr>
                <th className="sticky left-0 bg-paper px-3 py-2 text-left font-semibold">Muscle</th>
                {ordered.map((w) => (
                  <th key={w.id} className="px-3 py-2 font-semibold">
                    W{w.week_number}
                    {w.status !== "live" && <span className="block text-[10px] font-normal">draft</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...MUSCLES, "TOTAL"].map((m) => (
                <tr key={m} className={m === "TOTAL" ? "bg-paper font-bold" : ""}>
                  <td className="sticky left-0 bg-white px-3 py-1.5 text-left text-ink">{m}</td>
                  {ordered.map((w, i) => {
                    const v = rows[m][w.week_number] ?? 0;
                    const prev = i > 0 ? rows[m][ordered[i - 1].week_number] ?? 0 : null;
                    const tone = prev == null || m === "TOTAL" ? "" : v > prev ? "text-navy" : v < prev ? "text-[#9A5419]" : "";
                    return (
                      <td key={w.id} className={`px-3 py-1.5 tabular-nums ${tone} ${v === 0 ? "text-line" : ""}`}>
                        {v === 0 ? "–" : fmt(v)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {Object.keys(uncounted).length > 0 && (
          <p className="border-t border-line px-4 py-2 text-xs text-[#9A5419]">
            Not counted (pattern unknown):{" "}
            {Object.entries(uncounted)
              .map(([w, names]) => `W${w}: ${Array.from(new Set(names)).join(", ")}`)
              .join(" · ")}
          </p>
        )}
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="border-b border-line px-4 py-3">
          <SectionTitle>Training volume vs last time{latest ? ` · Week ${latest}` : ""}</SectionTitle>
          <p className="-mt-2 text-xs text-muted">
            From logged sets only: reps × weight (lb converted to kg), bodyweight = reps, holds = seconds. Compared with the previous week the same
            exercise was logged on the same machine. A weight written per side and logged as the pair is halved; pull-ups and chin-ups count body weight, plus the weight added or less the support.
          </p>
        </div>
        {!latest ? (
          <p className="px-4 py-3 text-sm text-muted">No logged sets yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-paper text-xs text-muted">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold">Exercise</th>
                  <th className="px-4 py-2 text-right font-semibold">Before</th>
                  <th className="px-4 py-2 text-right font-semibold">Week {latest}</th>
                  <th className="px-4 py-2 text-right font-semibold">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {latestExercises.map((e) => {
                  const v = volume[keyOf(e.id, e.exercise_name)] ?? {};
                  const now = v[latest];
                  const prevWeek = Object.keys(v).map(Number).filter((n) => n < latest).sort((a, b) => b - a)[0];
                  const before = prevWeek != null ? v[prevWeek] : undefined;
                  const pct = now != null && before ? ((now - before) / before) * 100 : null;
                  // logged before, but only on another machine: nothing to compare with
                  const elsewhere = before == null && Array.from(everyWeek[e.exercise_name.trim().toLowerCase()] ?? []).some((n) => n < latest);
                  return (
                    <tr key={e.id}>
                      <td className="px-4 py-2">
                        <span className="text-ink">{e.exercise_name}</span> <span className="text-xs text-muted">{e.session}</span>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted">
                        {before != null ? `${Math.round(before)}${prevWeek !== latest - 1 ? ` (W${prevWeek})` : ""}` : elsewhere ? "another machine" : "–"}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-ink">{now != null ? Math.round(now) : "not logged"}</td>
                      <td
                        className={`px-4 py-2 text-right font-semibold tabular-nums ${
                          pct == null ? "text-muted" : pct > 0 ? "text-navy" : pct < 0 ? "text-[#9A5419]" : "text-ink"
                        }`}
                      >
                        {pct == null ? "–" : `${pct > 0 ? "+" : ""}${pct.toFixed(0)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
