"use client";

import { niceDate } from "@/lib/dates";

import { useState } from "react";
import { STATUSES, STATUS_LABEL } from "@/lib/status";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Card, SectionTitle } from "@/components/ui";
import { waNumber } from "@/lib/wa";
import { macroCalorieCheck } from "@/lib/nutrition-suggest";
import AutoTextarea from "@/components/auto-textarea";

export const input = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-navy";
export const label = "flex flex-col gap-1 text-xs font-semibold text-muted";

export function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function run(fn: (sb: ReturnType<typeof createClient>) => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    setSaved(false);
    let res: { error: { message: string } | null };
    try {
      res = await fn(createClient());
    } catch (e) {
      res = { error: { message: navigator.onLine ? (e as Error).message : "You're offline. Nothing was saved." } };
    }
    setBusy(false);
    if (res.error) {
      setError(`Not saved: ${res.error.message}`);
      return false;
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 4000);
    router.refresh();
    return true;
  }
  return { busy, error, saved, run };
}

export function SaveRow({ busy, error, saved, label = "Save", onCancel }: { busy: boolean; error: string | null; saved?: boolean; label?: string; onCancel?: () => void }) {
  return (
    <div className="flex items-center justify-end gap-3">
      {error && <p className="mr-auto text-sm text-red-700">{error}</p>}
      {saved && !error && (
        <p role="status" className="mr-auto text-sm font-medium text-navy">
          ✓ Saved
        </p>
      )}
      {onCancel && (
        <button type="button" onClick={onCancel} className="text-sm text-muted">
          Cancel
        </button>
      )}
      <button disabled={busy} className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
        {busy ? "Saving…" : saved ? "Saved ✓" : label}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
export type ClientDetails = {
  id: string;
  app_access?: boolean;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  phase: string | null;
  training_status: string | null;
  nutrition_phase: string | null;
  paid_till: string | null;
  currency: string;
  timezone: string;
  weight_unit: "kg" | "lb";
  date_of_birth: string | null;
  sex: string | null;
  target_weight: number | null;
  main_goal: string | null;
};

export type WeightContext = { latest: { weight: number; date: string } | null; weekAvg: number | null; start: number | null };

const r1 = (n: number) => Math.round(n * 10) / 10;
const shortDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });


export function ClientDetailsForm({ client, weights, phoneSaved = true }: { client: ClientDetails; weights?: WeightContext; phoneSaved?: boolean }) {
  const initialSaved = phoneSaved;
  const [v, setV] = useState(client);
  const { busy, error, saved, run } = useSave();
  const set = (k: keyof ClientDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV({ ...v, [k]: e.target.value === "" ? null : e.target.value });

  return (
    <Card>
      <SectionTitle>Client details</SectionTitle>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const { id, ...rest } = v;
          void run((sb) => sb.from("clients").update({ ...rest, email: rest.email?.trim().toLowerCase() || null, phone: rest.phone?.trim() || null }).eq("id", id).select("id").single());
        }}
        className="flex flex-col gap-3"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            Name
            <input className={input} value={v.name} onChange={set("name")} required />
          </label>
          <label className={label}>
            Email (used to sign in)
            <input className={input} type="email" value={v.email ?? ""} onChange={set("email")} />
          </label>
          <div className={label}>
            <label htmlFor="client-phone">Phone (with country code)</label>
            <input id="client-phone" className={input} type="tel" inputMode="tel" placeholder="+91 98765 43210" value={v.phone ?? ""} onChange={set("phone")} />
            {waNumber(v.phone) && (
              <span className="mt-0.5 flex gap-2 font-normal">
                <a href={`tel:+${waNumber(v.phone)}`} className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-navy">
                  📞 Call
                </a>
                <a href={`https://wa.me/${waNumber(v.phone)}`} target="_blank" rel="noreferrer" className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-[#1E7A4A]">
                  💬 WhatsApp
                </a>
              </span>
            )}
            {client.phone && !initialSaved && <span className="text-xs font-normal text-muted">From their registration form. Save to keep it here.</span>}
          </div>
          <label className={`${label} sm:col-span-2`}>
            <span className="flex items-center gap-2">
              <input type="checkbox" checked={v.app_access !== false} onChange={(e) => setV({ ...v, app_access: e.target.checked })} />
              On the app
            </span>
            <span className="text-xs font-normal text-muted">
              {v.app_access !== false
                ? "They can sign in with the email above, and the app tracks their plan, logging and check-ins."
                : "Off: they can't sign in, and the app doesn't expect logs or check-ins from them. Their plan stays outside the app."}
            </span>
          </label>
          <label className={label}>
            Status
            <select className={input} value={v.status} onChange={set("status")}>
              {STATUSES.map((k) => [k, STATUS_LABEL[k]]).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </label>
          <label className={label}>
            Training status
            <select className={input} value={v.training_status ?? ""} onChange={set("training_status")}>
              <option value="">–</option>
              {["Beginner", "Intermediate", "Advanced"].map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className={label}>
            Phase
            <select className={input} value={v.phase ?? ""} onChange={set("phase")}>
              <option value="">–</option>
              {["Muscular Endurance", "Hypertrophy", "Strength", "Power", "Rehab", "Maintenance"].map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className={label}>
            Nutrition phase
            <select className={input} value={v.nutrition_phase ?? ""} onChange={set("nutrition_phase")}>
              <option value="">–</option>
              {["Calorie Deficit", "Maintenance", "Calorie Surplus"].map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className={label}>
            Main goal (shown to the client)
            <input className={input} value={v.main_goal ?? ""} onChange={set("main_goal")} placeholder="e.g. Lose 8 kg and keep it off" />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className={label}>
              Target weight
              <input className={input} inputMode="decimal" value={v.target_weight ?? ""} onChange={set("target_weight")} />
            </label>
            <label className={label}>
              Date of birth
              <input className={input} type="date" value={v.date_of_birth ?? ""} onChange={set("date_of_birth")} />
            </label>
            <label className={label}>
              Sex
              <select className={input} value={v.sex ?? ""} onChange={set("sex")}>
                <option value="">–</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </label>
          </div>
          {weights && (weights.latest || weights.start != null) && (
            <p className="-mt-1 text-xs text-muted sm:col-span-2">
              {weights.latest && (
                <>
                  Current: <b className="text-ink">{weights.weekAvg ?? weights.latest.weight} {v.weight_unit}</b>
                  {weights.weekAvg != null ? " (last 7 days' average" : " (last weigh-in"}, {shortDate(weights.latest.date)})
                </>
              )}
              {weights.start != null && <> · Started at {weights.start} {v.weight_unit}</>}
              {weights.latest && v.target_weight != null && String(v.target_weight).trim() !== "" && !Number.isNaN(Number(v.target_weight)) && (
                <>
                  {" · "}
                  {(() => {
                    const diff = r1(Number(v.target_weight) - (weights.weekAvg ?? weights.latest.weight));
                    return diff === 0 ? "Target equals current" : `Target is ${Math.abs(diff)} ${v.weight_unit} ${diff < 0 ? "below" : "above"} current`;
                  })()}
                </>
              )}
            </p>
          )}
          <label className={label}>
            Paid till
            <input className={input} type="date" value={v.paid_till ?? ""} onChange={set("paid_till")} />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className={label}>
              Currency
              <select className={input} value={v.currency} onChange={set("currency")}>
                {["INR", "CAD", "USD", "GBP", "EUR", "HKD"].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label className={label}>
              Units
              <select className={input} value={v.weight_unit} onChange={set("weight_unit")}>
                <option>kg</option>
                <option>lb</option>
              </select>
            </label>
            <label className={label}>
              Timezone
              <select className={input} value={v.timezone} onChange={set("timezone")}>
                {["Asia/Kolkata", "America/Toronto", "America/Vancouver", "America/New_York", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Hong_Kong", "Asia/Dubai", "Asia/Singapore", "Australia/Sydney"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <SaveRow busy={busy} error={error} saved={saved} />
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------
type Target = { goal: string | null; calories_min: number | null; calories_max: number | null; protein_g: number | null; protein_max?: number | null; carbs_max?: number | null; fiber_max?: number | null; fat_min: number | null; fat_max: number | null; fiber_g: number | null; carbs_g: number | null; effective_from?: string } | null;

export function TargetsForm({ clientId, current }: { clientId: string; current: Target }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({
    goal: current?.goal ?? "",
    calories_min: current?.calories_min?.toString() ?? "",
    calories_max: current?.calories_max?.toString() ?? "",
    protein_g: current?.protein_g?.toString() ?? "",
    protein_max: current?.protein_max?.toString() ?? "",
    carbs_g: current?.carbs_g?.toString() ?? "",
    carbs_max: current?.carbs_max?.toString() ?? "",
    fat_min: current?.fat_min?.toString() ?? "",
    fat_max: current?.fat_max?.toString() ?? "",
    fiber_g: current?.fiber_g?.toString() ?? "",
    fiber_max: current?.fiber_max?.toString() ?? "",
  });
  const { busy, error, saved, run } = useSave();
  const n = (s: string) => (s.trim() === "" ? null : Math.round(Number(s)));
  const rng = (lo: number | null | undefined, hi: number | null | undefined) => (lo != null && hi != null && lo !== hi ? `${lo}-${hi}` : lo ?? hi ?? "–");
  const kcalCheck = macroCalorieCheck({
    calories: { min: n(v.calories_min), max: n(v.calories_max) },
    protein: { min: n(v.protein_g), max: n(v.protein_max) },
    carbs: { min: n(v.carbs_g), max: n(v.carbs_max) },
    fat: { min: n(v.fat_min), max: n(v.fat_max) },
  });

  return (
    <Card>
      <SectionTitle aside={!open && <button onClick={() => setOpen(true)} className="text-sm font-medium text-navy">Change</button>}>
        Nutrition targets
      </SectionTitle>
      {!open ? (
        current ? (
          <p className="text-sm text-ink">
            <span className="font-semibold">{current.goal ?? "No goal"}</span> · {rng(current.calories_min, current.calories_max)} kcal · {rng(current.protein_g, current.protein_max)}g protein
            {current.carbs_g != null || current.carbs_max != null ? ` · ${rng(current.carbs_g, current.carbs_max)}g carbs` : ""} · {rng(current.fat_min, current.fat_max)}g fat · {rng(current.fiber_g, current.fiber_max)}g fiber
            <span className="block text-xs text-muted">Since {current.effective_from}</span>
          </p>
        ) : (
          <p className="text-sm text-muted">No targets set.</p>
        )
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (kcalCheck && !kcalCheck.ok) return; // the mismatch is shown in red above Save
            const today = new Date().toISOString().slice(0, 10);
            const ok = await run((sb) =>
              sb.from("nutrition_targets").upsert(
                {
                  client_id: clientId,
                  effective_from: today,
                  goal: v.goal || null,
                  calories_min: n(v.calories_min),
                  calories_max: n(v.calories_max),
                  protein_g: n(v.protein_g),
                  protein_max: n(v.protein_max),
                  carbs_g: n(v.carbs_g),
                  carbs_max: n(v.carbs_max),
                  fat_min: n(v.fat_min),
                  fat_max: n(v.fat_max),
                  fiber_g: n(v.fiber_g),
                  fiber_max: n(v.fiber_max),
                },
                { onConflict: "client_id,effective_from" }
              )
            );
            if (ok) setOpen(false);
          }}
          className="flex flex-col gap-3"
        >
          <p className="text-xs text-muted">Leave a max blank for no upper limit (or a min blank for no lower limit). New targets apply from today. Earlier weeks keep the targets that were in force then.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className={`${label} col-span-2`}>
              Goal
              <input className={input} value={v.goal} onChange={(e) => setV({ ...v, goal: e.target.value })} placeholder="FAT LOSS" />
            </label>
            {([
              ["calories_min", "kcal min"], ["calories_max", "kcal max"], ["protein_g", "Protein min g"], ["protein_max", "Protein max g"],
              ["carbs_g", "Carbs min g"], ["carbs_max", "Carbs max g"], ["fat_min", "Fat min g"], ["fat_max", "Fat max g"],
              ["fiber_g", "Fiber min g"], ["fiber_max", "Fiber max g"],
            ] as const).map(([k, l]) => (
              <label key={k} className={label}>
                {l}
                <input className={input} inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
              </label>
            ))}
          </div>
          {kcalCheck && (
            <p className={`text-xs ${kcalCheck.ok ? "text-muted" : "text-red-700"}`}>
              {kcalCheck.ok
                ? `Macros add up to ${kcalCheck.macroMin === kcalCheck.macroMax ? kcalCheck.macroMin : `${kcalCheck.macroMin}–${kcalCheck.macroMax}`} kcal.`
                : kcalCheck.message}
            </p>
          )}
          <SaveRow busy={busy} error={error} saved={saved} onCancel={() => setOpen(false)} />
        </form>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
export type Restriction = {
  id: string;
  condition: string;
  status: "Active" | "Resolved" | "Unverified";
  programming_notes: string | null;
  last_confirmed: string | null;
  client_label: string | null;
  client_explanation: string | null;
  show_to_client: boolean;
};

export function HealthRegister({ clientId, items }: { clientId: string; items: Restriction[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <Card>
      <SectionTitle aside={editing === null && <button onClick={() => setEditing("new")} className="text-sm font-medium text-navy">Add</button>}>
        Health & restrictions
      </SectionTitle>
      <ul className="flex flex-col divide-y divide-line">
        {items.map((r) =>
          editing === r.id ? (
            <li key={r.id} className="py-3">
              <RestrictionForm clientId={clientId} item={r} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={r.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
              <div>
                <p className="font-semibold text-ink">
                  {r.condition}{" "}
                  <span className={`ml-1 text-xs font-medium ${r.status === "Active" ? "text-[#9A5419]" : "text-muted"}`}>{r.status}</span>
                </p>
                {r.programming_notes && <p className="text-ink/80">Programming: {r.programming_notes}</p>}
                <p className="text-xs text-muted">
                  {r.show_to_client && r.client_label ? `Client sees: “${r.client_label}${r.client_explanation ? ` — ${r.client_explanation}` : ""}”` : "Hidden from client"}
                  {r.last_confirmed ? ` · confirmed ${r.last_confirmed}` : ""}
                </p>
              </div>
              <button onClick={() => setEditing(r.id)} className="text-sm text-navy">Edit</button>
            </li>
          )
        )}
        {items.length === 0 && editing !== "new" && <li className="py-2 text-sm text-muted">Nothing on file.</li>}
      </ul>
      {editing === "new" && <RestrictionForm clientId={clientId} onDone={() => setEditing(null)} />}
    </Card>
  );
}

function RestrictionForm({ clientId, item, onDone }: { clientId: string; item?: Restriction; onDone: () => void }) {
  const [v, setV] = useState({
    condition: item?.condition ?? "",
    status: item?.status ?? "Active",
    programming_notes: item?.programming_notes ?? "",
    last_confirmed: item?.last_confirmed ?? new Date().toISOString().slice(0, 10),
    client_label: item?.client_label ?? "",
    client_explanation: item?.client_explanation ?? "",
    show_to_client: item?.show_to_client ?? true,
  });
  const { busy, error, saved, run } = useSave();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const row = {
          ...v,
          programming_notes: v.programming_notes || null,
          client_label: v.client_label || null,
          client_explanation: v.client_explanation || null,
          last_confirmed: v.last_confirmed || null,
        };
        const ok = await run((sb) =>
          item ? sb.from("health_restrictions").update(row).eq("id", item.id) : sb.from("health_restrictions").insert({ ...row, client_id: clientId })
        );
        if (ok) onDone();
      }}
      className="mt-2 flex flex-col gap-3 rounded-xl bg-paper p-3"
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={`${label} sm:col-span-2`}>
          Condition (your wording)
          <input className={input} required value={v.condition} onChange={(e) => setV({ ...v, condition: e.target.value })} />
        </label>
        <label className={label}>
          Status
          <select className={input} value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Restriction["status"] })}>
            <option>Active</option>
            <option>Unverified</option>
            <option>Resolved</option>
          </select>
        </label>
        <label className={`${label} sm:col-span-2`}>
          What you program around it (coach only)
          <input className={input} value={v.programming_notes} onChange={(e) => setV({ ...v, programming_notes: e.target.value })} />
        </label>
        <label className={label}>
          Last confirmed
          <input className={input} type="date" value={v.last_confirmed} onChange={(e) => setV({ ...v, last_confirmed: e.target.value })} />
        </label>
        <label className={label}>
          Client sees (short label)
          <input className={input} value={v.client_label} onChange={(e) => setV({ ...v, client_label: e.target.value })} placeholder="Lower back" />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Client sees (what we do about it)
          <input className={input} value={v.client_explanation} onChange={(e) => setV({ ...v, client_explanation: e.target.value })} placeholder="We avoid heavy bending under load" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={v.show_to_client} onChange={(e) => setV({ ...v, show_to_client: e.target.checked })} />
        Show on the client&apos;s &ldquo;What we&apos;re working around&rdquo; list
      </label>
      <SaveRow busy={busy} error={error} saved={saved} onCancel={onDone} />
    </form>
  );
}

// ---------------------------------------------------------------------------
export type Note = { id: string; kind: string; body: string; note_date: string; source: string | null; resolved_at: string | null };

export function CoachNotes({ clientId, notes, challenges = false }: { clientId: string; notes: Note[]; /** "Working through" exists (migration 0050 run) */ challenges?: boolean }) {
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("timeline");
  const { busy, error, saved, run } = useSave();
  const flags = notes.filter((n) => n.kind === "flag" && !n.resolved_at);
  const rest = notes.filter((n) => !(n.kind === "flag" && !n.resolved_at));

  return (
    <Card>
      <SectionTitle>Coach notes (never shown to the client)</SectionTitle>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!body.trim()) return;
          const ok = await run((sb) => sb.from("coach_notes").insert({ client_id: clientId, kind, body: body.trim() }));
          if (ok) setBody("");
        }}
        className="mb-4 flex flex-col gap-2"
      >
        <AutoTextarea className={input} rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Call notes, decisions, things to watch…" />
        <div className="flex items-center gap-2">
          <select className={`${input} w-auto`} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="timeline">Timeline</option>
            <option value="flag">Open flag</option>
            <option value="suggestion">Suggestion</option>
            <option value="snapshot">Snapshot</option>
          </select>
          <div className="ml-auto">
            <SaveRow busy={busy} error={error} saved={saved} label="Add note" />
          </div>
        </div>
      </form>

      {flags.length > 0 && (
        <ul className="mb-3 flex flex-col gap-2">
          {flags.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-3 rounded-r-lg border-l-4 border-amber bg-amber-tint px-3 py-2 text-sm">
              <span className="text-ink">{n.body}</span>
              <span className="flex shrink-0 flex-col items-end gap-1 text-xs font-medium text-[#9A5419]">
                <button onClick={() => run((sb) => sb.from("coach_notes").update({ resolved_at: new Date().toISOString() }).eq("id", n.id))}>Resolve</button>
                {challenges && (
                  <button
                    title="Move to Working through on the Profile"
                    onClick={() =>
                      run(async (sb) => {
                        // Short title; the full note becomes where it stands
                        const title = n.body.split(/[:.;(]/)[0].trim().slice(0, 80) || n.body.slice(0, 80);
                        const made = await sb.from("challenges").insert({ client_id: clientId, title, detail: n.body, started_on: n.note_date });
                        if (made.error) return made;
                        return sb.from("coach_notes").update({ resolved_at: new Date().toISOString() }).eq("id", n.id);
                      })
                    }
                    className="text-navy"
                  >
                    Working through
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <ul className="flex flex-col gap-2 text-sm">
        {rest.map((n) => (
          <li key={n.id} className="flex gap-3">
            <span className="w-20 shrink-0 text-xs text-muted">{niceDate(n.note_date, { weekday: false })}</span>
            <span className="text-ink">
              {n.kind !== "timeline" && <span className="mr-1 text-xs font-semibold uppercase text-muted">{n.kind}</span>}
              {n.body}
              {n.source && <span className="text-xs text-muted"> · {n.source}</span>}
            </span>
          </li>
        ))}
        {notes.length === 0 && <li className="text-muted">No notes yet.</li>}
      </ul>
    </Card>
  );
}
