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

export type Spend = { total: number; askAi: number; files: number; drafts: { label: string; usd: number; runs: number }[]; lastMonth: number };

export async function aiSpend(sb: AnySB): Promise<Spend> {
  const from = monthStartIST(1);
  const thisMonth = monthStartIST(0);
  const [{ data: usage }, { data: drafts }] = await Promise.all([
    sb.from("coach_ai_usage").select("cost_usd, created_at, feature:usage->>feature").gte("created_at", from).limit(5000),
    sb.from("ai_drafts").select("kind, model, usage, created_at").gte("created_at", from).not("usage", "is", null).limit(5000),
  ]);
  const out: Spend = { total: 0, askAi: 0, files: 0, drafts: [], lastMonth: 0 };
  const by: Record<string, { usd: number; runs: number }> = {};
  for (const r of (usage ?? []) as { cost_usd: number; created_at: string; feature: string | null }[]) {
    const usd = Number(r.cost_usd);
    if (r.created_at < thisMonth) {
      out.lastMonth += usd;
      continue;
    }
    if (r.feature === "file_read") out.files += usd;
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
  out.total = out.askAi + out.files + out.drafts.reduce((a, d) => a + d.usd, 0);
  return out;
}
