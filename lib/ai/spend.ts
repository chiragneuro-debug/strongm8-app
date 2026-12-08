import { costFor } from "./pricing";

// What the AI cost in a month, by feature: Ask AI chats, the drafts (week
// reviews, weekly notes, 4-week reviews, call prep) and reading files.
// Months run on India time. Works with the coach's own Supabase client.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySB = { from: (t: string) => any };

/** The start of this month (or an earlier one) in India time, as an ISO string. */
export const monthStartIST = (monthsBack = 0) => {
  const now = new Date(Date.now() + 5.5 * 3600000);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 1));
  return new Date(d.getTime() - 5.5 * 3600000).toISOString();
};

const KIND: Record<string, string> = { week_plan: "Week reviews", weekly_summary: "Weekly notes", profile: "4-week reviews", call_prep: "Call prep" };

export type Spend = { total: number; askAi: number; files: number; callActions: number; drafts: { label: string; usd: number; runs: number }[]; lastMonth: number };

export async function aiSpend(sb: AnySB): Promise<Spend> {
  const from = monthStartIST(1);
  const thisMonth = monthStartIST(0);
  const [{ data: usage }, { data: drafts }] = await Promise.all([
    sb.from("coach_ai_usage").select("cost_usd, created_at, feature:usage->>feature").gte("created_at", from).limit(5000),
    sb.from("ai_drafts").select("kind, model, usage, created_at").gte("created_at", from).not("usage", "is", null).limit(5000),
  ]);
  const out: Spend = { total: 0, askAi: 0, files: 0, callActions: 0, drafts: [], lastMonth: 0 };
  const by: Record<string, { usd: number; runs: number }> = {};
  for (const r of (usage ?? []) as { cost_usd: number; created_at: string; feature: string | null }[]) {
    const usd = Number(r.cost_usd);
    if (r.created_at < thisMonth) {
      out.lastMonth += usd;
      continue;
    }
    if (r.feature === "file_read") out.files += usd;
    else if (r.feature === "call_actions") out.callActions += usd;
    else if (r.feature) out.files += usd;
    else out.askAi += usd;
  }
  for (const d of (drafts ?? []) as { kind: string; model: string | null; usage: Record<string, number>; created_at: string }[]) {
    const usd = costFor(d.model, d.usage);
    if (d.created_at < thisMonth) {
      out.lastMonth += usd;
      continue;
    }
    const label = KIND[d.kind] ?? d.kind;
    by[label] ??= { usd: 0, runs: 0 };
    by[label].usd += usd;
    by[label].runs += 1;
  }
  out.drafts = Object.entries(by)
    .map(([label, v]) => ({ label, ...v }))
    .sort((a, b) => b.usd - a.usd);
  out.total = out.askAi + out.files + out.callActions + out.drafts.reduce((a, d) => a + d.usd, 0);
  return out;
}

export type DaySpend = { date: string; askAi: number; drafts: number; other: number };

/** What the AI cost each day (India time) over the last `days` days, oldest first. */
export async function aiDaily(sb: AnySB, days = 30): Promise<DaySpend[]> {
  const ist = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600000).toISOString().slice(0, 10);
  const todayIst = ist(new Date().toISOString());
  const first = new Date(Date.parse(todayIst + "T00:00:00Z") - (days - 1) * 86400000).toISOString().slice(0, 10);
  const since = new Date(Date.parse(first + "T00:00:00Z") - 5.5 * 3600000).toISOString();
  const [{ data: usage }, { data: drafts }] = await Promise.all([
    sb.from("coach_ai_usage").select("cost_usd, created_at, feature:usage->>feature").gte("created_at", since).limit(10000),
    sb.from("ai_drafts").select("model, usage, created_at").gte("created_at", since).not("usage", "is", null).limit(10000),
  ]);
  const by = new Map<string, DaySpend>();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.parse(first + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10);
    by.set(d, { date: d, askAi: 0, drafts: 0, other: 0 });
  }
  for (const r of (usage ?? []) as { cost_usd: number; created_at: string; feature: string | null }[]) {
    const row = by.get(ist(r.created_at));
    if (!row) continue;
    if (r.feature) row.other += Number(r.cost_usd);
    else row.askAi += Number(r.cost_usd);
  }
  for (const d of (drafts ?? []) as { model: string | null; usage: Record<string, number>; created_at: string }[]) {
    const row = by.get(ist(d.created_at));
    if (row) row.drafts += costFor(d.model, d.usage);
  }
  return Array.from(by.values());
}
