"use server";

// Asking a client to redo some assessment tests (migration 0057). Chirag ticks
// tests in an assessment with a reason; the client sees a tile and sends the
// new results, each replacing the old result in the same assessment.

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { attempt } from "@/lib/action-result";
import { TESTS } from "@/lib/tests-catalog";

const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);
const num = (v: string) => {
  const m = v.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const norm = (x: string) => x.trim().toLowerCase();

async function coachOnly() {
  const viewer = await getViewer();
  if (viewer?.role !== "coach") throw new Error("Coach only.");
  return createClient();
}

async function askRedoRun(input: { assessmentId: string; resultIds: string[]; reason: string }) {
  const sb = await coachOnly();
  if (!isId(input.assessmentId) || !input.resultIds.length || !input.resultIds.every(isId)) throw new Error("Pick the tests to redo.");
  const reason = input.reason.trim().slice(0, 500);
  if (!reason) throw new Error("Say why, so they know what to change.");
  const { data: a } = await sb.from("assessments").select("id, client_id, number").eq("id", input.assessmentId).maybeSingle();
  if (!a) throw new Error("That assessment isn't there any more.");
  const { data: rs, error } = await sb.from("assessment_results").select("id, section, test_name, unit").eq("assessment_id", a.id).in("id", input.resultIds);
  if (error) throw new Error(error.message);
  if (!rs?.length) throw new Error("Those tests aren't in this assessment.");
  // An open ask for the same test is replaced by this one
  const { error: e1 } = await sb.from("test_redos").update({ cancelled_at: new Date().toISOString() }).in("result_id", rs.map((r) => r.id)).is("done_at", null).is("cancelled_at", null);
  if (e1) throw new Error(/test_redos/.test(e1.message) ? "Run migration 0057 in the SQL editor first." : e1.message);
  const { error: e2 } = await sb.from("test_redos").insert(
    rs.map((r) => ({ client_id: a.client_id, assessment_id: a.id, result_id: r.id, section: r.section, test_name: r.test_name, unit: r.unit, reason }))
  );
  if (e2) throw new Error(e2.message);
  // Tell the client (a failed push must not undo the ask)
  try {
    const admin = createAdminClient();
    const { data: c } = (await admin?.from("clients").select("auth_user_id").eq("id", a.client_id).maybeSingle()) ?? { data: null };
    const names = rs.map((r) => r.test_name);
    if (admin && c?.auth_user_id)
      await notifyUser(admin, c.auth_user_id as string, "messages", {
        title: "Chirag",
        body: `Please redo ${names.length === 1 ? "this test" : "these tests"}: ${names.join(", ")}. ${reason}`.slice(0, 300),
        url: "/start/redo",
        tag: `redo-${a.client_id}`,
      });
  } catch (e) {
    console.error("redo notify", (e as Error).message);
  }
  revalidatePath(`/coach/clients/${a.client_id}`);
  return { asked: rs.length };
}

async function cancelRedoRun(id: string) {
  const sb = await coachOnly();
  if (!isId(id)) throw new Error("Unknown ask.");
  const { error } = await sb.from("test_redos").update({ cancelled_at: new Date().toISOString() }).eq("id", id).is("done_at", null);
  if (error) throw new Error(error.message);
  return { ok: true };
}

/** The client's redone tests: each replaces the old result, which is kept in the note. */
async function submitRedosRun(input: { testedOn: string; items: { id: string; value: string; notes: string; files: number }[] }) {
  const viewer = await getViewer();
  if (viewer?.role !== "client") throw new Error("Please sign in again.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Something isn't set up on the server. Please message Chirag.");
  const today = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.testedOn) || input.testedOn > today) throw new Error("Pick the date you redid them.");
  const ids = input.items.map((i) => i.id).filter(isId);
  const { data: open } = await admin.from("test_redos").select("id, assessment_id, result_id, section, test_name, unit").eq("client_id", viewer.client.id).in("id", ids).is("done_at", null).is("cancelled_at", null);
  const asks = (open ?? []) as { id: string; assessment_id: string; result_id: string | null; section: string; test_name: string; unit: string | null }[];
  if (!asks.length) throw new Error("These have already been sent, or Chirag took the ask back.");

  const sent: string[] = [];
  for (const ask of asks) {
    const it = input.items.find((i) => i.id === ask.id)!;
    const videoOnly = !!TESTS.find((t) => norm(t.name) === norm(ask.test_name))?.videoOnly;
    const value = videoOnly ? (it.files ? "Video sent" : "") : it.value.trim().slice(0, 200);
    const why = it.notes.trim().slice(0, 400);
    if (!value && !why) continue;
    // The result asked about; if the tests form has since replaced it, the same test in that assessment
    const { data: byId } = ask.result_id ? await admin.from("assessment_results").select("id, value").eq("id", ask.result_id).maybeSingle() : { data: null };
    const { data: byName } = byId ? { data: null } : await admin.from("assessment_results").select("id, value").eq("assessment_id", ask.assessment_id).eq("test_name", ask.test_name).limit(1).maybeSingle();
    const old = (byId ?? byName) as { id: string; value: string | null } | null;
    const notes = [
      why ? (value ? why : `Couldn't do it: ${why}`) : null,
      videoOnly && it.files ? `${it.files} video${it.files > 1 ? "s" : ""} sent, for Chirag to judge` : it.files ? `${it.files} photo/video sent` : null,
      `Redone${old?.value ? ` (was ${old.value})` : ""}`,
    ].filter(Boolean).join(" · ");
    const row = { value: value || null, value_numeric: value && !videoOnly ? num(value) : null, tested_on: input.testedOn, notes };
    const { error } = old
      ? await admin.from("assessment_results").update(row).eq("id", old.id)
      : await admin.from("assessment_results").insert({ ...row, assessment_id: ask.assessment_id, section: ask.section, test_name: ask.test_name, unit: ask.unit, order_index: 99 });
    if (error) throw new Error(error.message);
    await admin.from("test_redos").update({ done_at: new Date().toISOString() }).eq("id", ask.id);
    sent.push(ask.test_name);
  }
  if (!sent.length) throw new Error("Enter a result for at least one test, or say why you couldn't do it.");
  for (const uid of await coachUserIds(admin)) {
    await notifyUser(admin, uid, "messages", {
      title: `${viewer.client.name} redid ${sent.length === 1 ? "a test" : `${sent.length} tests`}`,
      body: sent.join(", "),
      url: `/coach/clients/${viewer.client.id}?tab=profile`,
      tag: `redo-${viewer.client.id}`,
    }).catch(() => {});
  }
  revalidatePath("/today");
  revalidatePath("/start");
  return { sent: sent.length };
}

export async function askRedo(...a: Parameters<typeof askRedoRun>) {
  return attempt(() => askRedoRun(...a));
}
export async function cancelRedo(...a: Parameters<typeof cancelRedoRun>) {
  return attempt(() => cancelRedoRun(...a));
}
export async function submitRedos(...a: Parameters<typeof submitRedosRun>) {
  return attempt(() => submitRedosRun(...a));
}
