"use server";

// Assessment retests entered by the client, and the coach's next-4-week targets.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";

// A test they couldn't do comes as `note` with no value: it still counts towards the retest (lib/retest.ts).
export async function submitRetest(input: { testedOn: string; results: { section: string; test_name: string; value: string; unit: string | null; note?: string }[] }) {
  const viewer = await getViewer();
  if (viewer?.role !== "client") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Not set up on the server yet.");
  const clientId = viewer.client.id;
  const results = input.results.map((r) => ({ ...r, value: r.value.trim(), note: r.value.trim() ? "" : (r.note ?? "").trim().slice(0, 500) })).filter((r) => r.value || r.note);
  if (!results.length) throw new Error("Enter at least one result.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.testedOn) || input.testedOn > new Date(Date.now() + 86400000).toISOString().slice(0, 10)) throw new Error("Check the test date.");

  // Only test names the client already has, so the comparison lines up
  const { data: known } = await admin
    .from("assessment_results")
    .select("test_name, section, assessments!inner ( client_id )")
    .eq("assessments.client_id", clientId);
  const allowed = new Set((known ?? []).map((k) => `${k.section}|${k.test_name}`));
  const clean = results.filter((r) => allowed.has(`${r.section}|${r.test_name}`));
  if (!clean.length) throw new Error("Those tests aren't on your assessment.");

  const { data: last } = await admin.from("assessments").select("number").eq("client_id", clientId).order("number", { ascending: false }).limit(1).maybeSingle();
  const number = (last?.number ?? 0) + 1;
  // Vitals alone (or bloods) aren't a fitness test
  const full = clean.some((r) => r.value && !["Bloods", "Body composition", "Vitals"].includes(r.section));
  const { data: a, error } = await admin
    .from("assessments")
    .insert({ client_id: clientId, number, data_entry_date: input.testedOn, is_full_fitness: full, submitted_by: "client", notes: "Entered by the client in the app" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const num = (v: string) => {
    const m = v.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const { error: e2 } = await admin.from("assessment_results").insert(
    clean.map((r, i) => ({
      assessment_id: a.id, section: r.section, test_name: r.test_name, value: r.value || null, value_numeric: r.value ? num(r.value) : null, unit: r.unit, tested_on: input.testedOn,
      notes: r.note ? `Couldn't do it: ${r.note}` : null, order_index: i,
    }))
  );
  if (e2) {
    await admin.from("assessments").delete().eq("id", a.id);
    throw new Error(e2.message);
  }
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", { title: viewer.client.name, body: `Entered retest results (Assessment #${number}, ${clean.filter((r) => r.value).length} tests${clean.some((r) => !r.value) ? `, ${clean.filter((r) => !r.value).length} couldn't do` : ""})`, url: `/coach/clients/${clientId}?tab=athlete`, tag: `retest-${clientId}` }).catch(() => {});
  }
  revalidatePath("/progress/profile");
  revalidatePath("/today");
  return { number };
}

export async function saveBlockTargets(clientId: string, fromWeek: number, items: { id?: string; description: string; status: string }[]) {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  const sb = createClient();
  const keep = items.filter((i) => i.description.trim());
  const { data: existing } = await sb.from("block_targets").select("id").eq("client_id", clientId).eq("from_week", fromWeek);
  const keepIds = new Set(keep.map((i) => i.id).filter(Boolean));
  const remove = (existing ?? []).map((e) => e.id).filter((id) => !keepIds.has(id));
  if (remove.length) await sb.from("block_targets").delete().in("id", remove);
  if (keep.length) {
    const { error } = await sb.from("block_targets").upsert(
      keep.map((i, n) => ({ ...(i.id ? { id: i.id } : {}), client_id: clientId, from_week: fromWeek, description: i.description.trim(), status: i.status, order_index: n }))
    );
    if (error) throw new Error(error.message);
  }
  revalidatePath(`/coach/clients/${clientId}`);
}
