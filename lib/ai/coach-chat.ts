import "server-only";
import { monthStartIST } from "./spend";
import Anthropic from "@anthropic-ai/sdk";
import type { Admin } from "@/lib/supabase/admin";
import { AI_MODEL, getClient } from "./claude";
import { buildContext, istToday } from "./context";
import { SYSTEM } from "./rules";
import { syncCallNotes } from "@/lib/call-notes";
import { planStatus } from "@/lib/plan-status";
import { needsAPush } from "@/lib/flags";
import { asQuestions, newQuestionId, type CheckinKind } from "@/lib/checkin";

// "Ask AI": Chirag chats with the app's AI. It can look up any client and
// change DRAFT weeks only (exercises, cardio, mobility, sessions and schedule,
// the check-in questions, the "New this week" note) and client records (settings,
// targets, goals, block targets, health register, coach notes, life events). Anything a client sees
// still needs Chirag's Approve. It never messages clients or touches live weeks.

// Opus 5.5 list prices, $ per million tokens (cache writes 1.25×, reads 0.05×)
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };
export const monthlyCap = () => Number(process.env.COACH_AI_MONTHLY_USD ?? 50) || 50;
const MAX_STEPS = 12;

export type ChatAction = { label: string; href?: string };
export type DisplayEntry = { role: "user" | "assistant"; text: string; actions?: ChatAction[]; at: string };

const GOAL_STATUS = ["Met", "Partial", "In progress", "Not set", "Not measured"];

const CHAT_RULES = `# Ask AI (chat with Chirag)
You are talking with Chirag directly, inside his coach app. Answer his questions about his clients and help him run the business.
- Look things up with the tools instead of guessing. Use list_clients for roster questions; client_details for anything about one client (plan vs logs, check-ins, chat, call notes, coach notes, health register, the current draft with item ids).
- You may change DRAFT weeks only, and only when Chirag asks you to (or clearly agrees to your suggestion): an exercise (change, add or remove), a cardio session, a mobility drill, the week's concerns and important instructions, the personal check-in questions, the "New this week" note. You may add coach notes and life events when he asks. When he asks, you may also set a client's training level, training phase, nutrition phase, target weight and main goal (update_client_settings), their nutrition targets (set_nutrition_targets: new targets apply from today, earlier weeks keep theirs) and which block template their program follows (list_templates, then set_program_template). You may add items to a client's health register or update them (add_health_item, update_health_item; item ids are in client_details): conditions, injuries and medical findings that programming must respect. New items are coach-only until Chirag ticks "show to client" on the profile, so say so. You may add, change or remove goals in the client's Goals list (add_goal, update_goal, remove_goal; goal ids are in client_details); clients see their goals. When a goal was achieved, prefer marking it Met (with evidence) over removing it, unless he says remove. On a draft you may also set warm-up sets, supersets, the rep test and "ask for a video" on an exercise (update_draft_exercise), move exercises (move_draft_exercise), add or remove cardio and mobility, and change the week's layout: which session is on which day (set_draft_schedule) and adding, renaming or removing sessions. You may set a client's 4-week block targets (set_block_targets; clients see them), edit coach notes or mark a flag resolved (update_coach_note), and confirm, dismiss or correct life events (update_life_event). Ids for all of these are in client_details. Point out anything in his numbers that doesn't add up before changing it, but if he confirms, make the change. Never claim to have changed anything a tool didn't confirm.
- You cannot change live weeks, message clients, approve or publish anything, or change payments. If he asks, say what he needs to tap instead (e.g. "Approve & publish" on the draft). Only name buttons and screens you know exist.
- A client's current week is always their latest live week; there is no setting for it. To move a client back a week, Chirag opens the newer live week on the client's Program tab and taps Unpublish (it becomes a draft again, and the client's app shows the week before).
- Be brief and concrete: short answers, numbers and dates from the data, client names. Use plain text with short lists; no tables, no headings.
- When you refer to a client's draft, say which week it is.
- When Chirag opens the chat from a draft's AI review, he usually wants to talk through the "Check these" items. Before changing anything, say briefly what you'd change and why (citing the data), unless he has already told you exactly what to do. After changing, list what changed in one line each.`;

// Strict tools are limited to 16 nullable parameters in all, so the newer
// draft tools run non-strict (runTool checks their input anyway)
const tool = (name: string, description: string, properties: Record<string, unknown>, strict = true): Anthropic.Beta.BetaTool => ({
  name,
  description,
  strict,
  input_schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false } as Anthropic.Beta.BetaTool.InputSchema,
});
const S = (description: string) => ({ type: "string", description });
const NS = (description: string) => ({ type: ["string", "null"], description });

const TOOLS: Anthropic.Beta.BetaTool[] = [
  tool("list_clients", "Every client with status, current week, phase, nutrition phase, paid till, whether they're on the app, their plan state (draft to approve / week to build / up to date, with the draft's week id) and any flags (needs a push, retest due).", {}),
  tool("client_details", "Everything about one client: profile, goals, health register, the last few weeks of plan vs what they logged, check-ins (with personal questions), weigh-ins, food, chat, Google Meet call notes, coach notes, life events, and their current DRAFT week with exercise/cardio/mobility ids.", { client_id: S("The client's id from list_clients.") }),
  tool("roster_logging", "For every active client signed in to the app, over the last N days: training days logged, last log date, weigh-ins, and when their last check-in came in.", { days: { type: "integer", description: "How many days back (1-28)." } }),
  tool("search_exercise_library", "Find exercises in Chirag's exercise library (names to use for swaps).", { query: S("Part of an exercise name or pattern, e.g. 'row' or 'hinge'.") }),
  tool(
    "update_draft_exercise",
    "Change one exercise in a DRAFT week. Pass null for anything to keep. If the draft shows it as SET BY SET, change reps/weight through set_plan. Weight as a short client-facing value like '16 kg dumbbells'; reps like '8 to 10'.",
    {
      week_id: S("The draft week's id."),
      exercise_id: S("The exercise id from the draft."),
      exercise_name: NS("New exercise name: must be an exact exercise-library name. Or null."),
      sets: { type: ["integer", "null"], description: "New sets, or null." },
      reps: NS("New reps, or null."),
      weight: NS("New weight, or null."),
      rest: NS("New rest, e.g. '90s', or null."),
      instructions: NS("New instructions for the client, or null."),
      set_plan: {
        type: ["array", "null"],
        items: { type: "object", properties: { reps: NS("Reps for this set."), weight: NS("Weight for this set.") }, required: ["reps", "weight"], additionalProperties: false },
        description: "Per-set targets, one per working set, to plan the sets differently (e.g. 10 @ 20 kg, 8 @ 22.5 kg, 6 @ 25 kg); it sets the number of sets too. [] makes every set the same again. Null to keep. Exercises marked SET BY SET must be changed this way, not with reps/weight.",
      },
      warmup_sets: {
        type: ["array", "null"],
        items: { type: "object", properties: { reps: NS("Reps."), weight: NS("Weight, or null.") }, required: ["reps", "weight"], additionalProperties: false },
        description: "The full list of warm-up sets before the working sets (they never count as working sets). [] removes them. Null to keep.",
      },
      superset: NS("Superset letter, e.g. 'A': exercises in the same session with the same letter are done back to back. '' removes it. Null to keep."),
      rep_test: { type: ["boolean", "null"], description: "True: the last set is a rep test (as many good reps as possible, 1-2 short of failure; the app estimates a 1RM). False turns it off. Null to keep." },
      record_video: { type: ["boolean", "null"], description: "True asks the client to film a set this week (form check); false stops asking. Null to keep." },
    },
    false
  ),
  tool(
    "move_draft_exercise",
    "Move an exercise within its session, or to another session of the same DRAFT week.",
    {
      week_id: S("The draft week's id."),
      exercise_id: S("The exercise id."),
      session_id: NS("Move it to this session (id from the draft), or null to keep it in its session."),
      after_exercise_id: NS("Put it straight after this exercise id, or null to put it first."),
    },
    false
  ),
  tool(
    "set_checkin_questions",
    "Replace the personal check-in questions on a DRAFT week (YOUR CHECK-IN THIS WEEK). Send the full list you want, usually 2-4. Keep an existing question's id to keep it; id null for a new one.",
    {
      week_id: S("The draft week's id."),
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: { id: NS("Existing question id, or null for new."), text: S("The question as the client reads it."), kind: { type: "string", enum: ["pain", "yesno", "text"] } },
          required: ["id", "text", "kind"],
          additionalProperties: false,
        },
      },
    }
  ),
  tool(
    "add_draft_exercise",
    "Add an exercise to a session of a DRAFT week (at the end of the session unless after_exercise_id is given). The name must be an exact exercise-library name.",
    {
      week_id: S("The draft week's id."),
      session_id: S("The session id from the draft."),
      exercise_name: S("Exact exercise-library name."),
      sets: { type: "integer", description: "Working sets." },
      reps: S("Reps, e.g. '10 to 12'."),
      weight: NS("Short weight value, or null."),
      rest: NS("Rest, e.g. '60s', or null."),
      instructions: NS("Instructions for the client, or null."),
      after_exercise_id: NS("Put it straight after this exercise id, or null for the end."),
    },
    false
  ),
  tool("remove_draft_exercise", "Remove one exercise from a DRAFT week.", { week_id: S("The draft week's id."), exercise_id: S("The exercise id from the draft.") }),
  tool(
    "update_draft_cardio",
    "Change one cardio session in a DRAFT week. Pass null for anything to keep.",
    {
      week_id: S("The draft week's id."),
      cardio_id: S("The cardio id from the draft."),
      mode: NS("e.g. 'Walk', 'Cycle', 'Zone 2', or null."),
      type: NS("e.g. 'Steady state', 'Intervals', or null."),
      duration: NS("e.g. '30 mins', or null."),
      work_rest: NS("e.g. '30s on / 90s off x 8', or null."),
      intensity: NS("e.g. 'HR 120-135' or 'RPE 6', or null."),
      instructions: NS("Instructions for the client, or null."),
    },
    false
  ),
  tool(
    "update_draft_mobility",
    "Change one mobility drill in a DRAFT week. Pass null for anything to keep.",
    {
      week_id: S("The draft week's id."),
      mobility_id: S("The mobility id from the draft."),
      exercise_name: NS("New drill name: an exact exercise-library name, or null."),
      sets: { type: ["integer", "null"], description: "New sets, or null." },
      reps: NS("New reps or hold, e.g. '30s each side', or null."),
    },
    false
  ),
  tool(
    "set_week_details",
    "Set a DRAFT week's 'Concerns' text and/or its 'Important instructions' list (both shown to the client). Pass null to keep one as it is. For instructions send the full list you want.",
    {
      week_id: S("The draft week's id."),
      concerns: NS("The new Concerns text ('' clears it), or null to keep."),
      important_instructions: { type: ["array", "null"], items: { type: "string" }, description: "The full new list of instructions, or null to keep." },
    },
    false
  ),
  tool("set_new_this_week_note", "Set the 'New this week' note on a DRAFT week (the client reads it once the week is approved). Chirag's voice, 1-3 short sentences. Null clears it.", { week_id: S("The draft week's id."), note: NS("The note, or null.") }),
  tool("add_coach_note", "Add a private coach note to a client's timeline (never shown to the client).", { client_id: S("The client's id."), body: S("The note.") }),
  tool(
    "update_client_settings",
    "Change a client's settings. Only the fields given change; null leaves a field as it is.",
    {
      client_id: S("The client's id."),
      training_level: { type: ["string", "null"], enum: ["Beginner", "Intermediate", "Advanced", null], description: "Experience level, or null." },
      phase: { type: ["string", "null"], enum: ["Muscular Endurance", "Hypertrophy", "Strength", "Power", "Rehab", "Maintenance", null], description: "Training phase, or null." },
      nutrition_phase: { type: ["string", "null"], enum: ["Calorie Deficit", "Maintenance", "Calorie Surplus", null], description: "Nutrition phase, or null." },
      target_weight: { type: ["number", "null"], description: "Target body weight in the client's weight unit, or null." },
      main_goal: NS("Main goal shown on their profile, e.g. 'Lose 4 kg in 12 weeks', or null."),
    },
    false
  ),
  tool(
    "set_nutrition_targets",
    "Set a client's daily nutrition targets from today. Fields left null keep their current target. For a single number, give the same min and max (protein_g, carbs_g and fiber_g are the minimums).",
    {
      client_id: S("The client's id."),
      goal: NS("Short goal label, e.g. 'FAT LOSS', or null."),
      calories_min: { type: ["integer", "null"], description: "kcal, or null." },
      calories_max: { type: ["integer", "null"], description: "kcal, or null." },
      protein_g: { type: ["integer", "null"], description: "minimum grams, or null." },
      protein_max: { type: ["integer", "null"], description: "maximum grams, or null." },
      carbs_g: { type: ["integer", "null"], description: "minimum grams, or null." },
      carbs_max: { type: ["integer", "null"], description: "maximum grams, or null." },
      fat_min: { type: ["integer", "null"], description: "grams, or null." },
      fat_max: { type: ["integer", "null"], description: "grams, or null." },
      fiber_g: { type: ["integer", "null"], description: "minimum grams, or null." },
      fiber_max: { type: ["integer", "null"], description: "maximum grams, or null." },
    },
    false
  ),
  tool(
    "add_health_item",
    "Add a condition, injury or medical finding to a client's health register (coach-only until Chirag shows it to the client). Every draft is checked against the register.",
    {
      client_id: S("The client's id."),
      condition: S("Coach wording, e.g. 'Pre-diabetes (HbA1c 6.1%, Mar 2026)' or 'Low back ache / sciatica history (L lower back strain, Aug 2026)'."),
      status: { type: "string", enum: ["Active", "Unverified", "Resolved"], description: "Active: confirmed and current. Unverified: from notes or a sheet, not yet confirmed with the client." },
      programming_notes: NS("What to program around it, coach-only, e.g. 'Avoid loaded spinal flexion; stop if pain above 3/10'. Or null."),
      client_label: NS("Short client-facing name, e.g. 'Lower back', for when Chirag shows it. Or null."),
      client_explanation: NS("One client-facing line, e.g. 'We keep heavy bending under load out for now'. Or null."),
    },
    false
  ),
  tool(
    "update_health_item",
    "Update an item in a client's health register: status, wording or programming notes. Null leaves a field as it is.",
    {
      item_id: S("The item id from client_details."),
      condition: NS("New coach wording, or null."),
      status: { type: ["string", "null"], enum: ["Active", "Unverified", "Resolved", null], description: "New status, or null." },
      programming_notes: NS("New programming notes, or null."),
      confirmed_today: { type: "boolean", description: "True if Chirag has just confirmed it with the client (sets last confirmed to today)." },
    },
    false
  ),
  tool(
    "add_goal",
    "Add a goal to a client's Goals list (the client sees it on their profile).",
    {
      client_id: S("The client's id."),
      description: S("The goal in plain words, e.g. 'Gain 2 kg (mostly lean mass) by the late-January DEXA'."),
      target_value: NS("Short target, e.g. '64 kg' or 'VO2max 45'. Or null."),
      horizon: { type: ["string", "null"], enum: ["short", "intermediate", "long", null], description: "short / intermediate / long term, or null." },
      category: NS("e.g. 'Muscle gain', 'Fat loss', 'Strength', 'Cardio'. Or null."),
      status: { type: ["string", "null"], enum: [...GOAL_STATUS, null], description: "Default 'In progress'." },
    },
    false
  ),
  tool(
    "update_goal",
    "Change a goal in a client's Goals list: wording, target, horizon, category, status (e.g. 'Met' when achieved) or evidence. Null leaves a field as it is.",
    {
      goal_id: S("The goal id from client_details."),
      description: NS("New wording, or null."),
      target_value: NS("New target, or null."),
      horizon: { type: ["string", "null"], enum: ["short", "intermediate", "long", null], description: "New horizon, or null." },
      category: NS("New category, or null."),
      status: { type: ["string", "null"], enum: [...GOAL_STATUS, null], description: "New status, or null." },
      evidence: NS("What shows progress or that it's met, e.g. 'Body fat 25.1% to 16.6% (DEXA, 3 Dec)'. Or null."),
    },
    false
  ),
  tool(
    "remove_goal",
    "Delete a goal from a client's Goals list, when Chirag says to remove it (to keep it as achieved, use update_goal with status 'Met' instead).",
    { goal_id: S("The goal id from client_details.") },
    false
  ),
  tool(
    "add_draft_cardio",
    "Add a cardio session to a DRAFT week.",
    {
      week_id: S("The draft week's id."),
      day_number: { type: ["integer", "null"], description: "Day 1-7 of the week, or null for any day." },
      mode: S("e.g. 'Incline Treadmill Walk', 'Cycling', 'Elliptical'."),
      type: NS("e.g. 'Steady state', 'Intervals', or null."),
      duration: NS("e.g. '30 minutes', or null."),
      work_rest: NS("e.g. '30s on / 90s off x 8', or null."),
      intensity: NS("e.g. 'Zone 2' or 'RPE 6', or null."),
      instructions: NS("Instructions for the client, or null."),
    },
    false
  ),
  tool("remove_draft_cardio", "Remove a cardio session from a DRAFT week.", { week_id: S("The draft week's id."), cardio_id: S("The cardio id from the draft.") }, false),
  tool(
    "add_draft_mobility",
    "Add a mobility drill to a DRAFT week's mobility set A or B.",
    {
      week_id: S("The draft week's id."),
      set_label: { type: "string", enum: ["A", "B"], description: "Mobility set A or B." },
      exercise_name: S("Exact exercise-library name."),
      sets: { type: ["integer", "null"], description: "Sets, or null." },
      reps: NS("Reps or hold, e.g. '10' or '30s each side', or null."),
    },
    false
  ),
  tool("remove_draft_mobility", "Remove a mobility drill from a DRAFT week.", { week_id: S("The draft week's id."), mobility_id: S("The mobility id from the draft.") }, false),
  tool(
    "set_draft_schedule",
    "Set which session (and mobility set) falls on each day of a DRAFT week. Send all 7 days; a day with no session is a rest day.",
    {
      week_id: S("The draft week's id."),
      days: {
        type: "array",
        items: {
          type: "object",
          properties: {
            day_number: { type: "integer", description: "1-7." },
            session_id: NS("Session id from the draft, or null for rest."),
            mobility_set: { type: ["string", "null"], enum: ["A", "B", null], description: "Mobility set that day, or null." },
          },
          required: ["day_number", "session_id", "mobility_set"],
          additionalProperties: false,
        },
      },
    },
    false
  ),
  tool(
    "add_draft_session",
    "Add an empty training session to a DRAFT week (then add exercises with add_draft_exercise and place it with set_draft_schedule).",
    { week_id: S("The draft week's id."), label: S("e.g. 'Session 4' or 'Lower 2'.") },
    false
  ),
  tool("rename_draft_session", "Rename a session in a DRAFT week.", { week_id: S("The draft week's id."), session_id: S("The session id."), label: S("The new name.") }, false),
  tool("remove_draft_session", "Remove a whole session (and its exercises) from a DRAFT week.", { week_id: S("The draft week's id."), session_id: S("The session id.") }, false),
  tool(
    "set_block_targets",
    "Set the 4-week block targets for a client's block starting at from_week (replaces that block's list; the client sees these). Use the latest block's from_week from client_details to edit the current block, or the next block's first week to start a new one.",
    {
      client_id: S("The client's id."),
      from_week: { type: "integer", description: "First week of the 4-week block." },
      targets: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: NS("Existing target id to keep it (from client_details), or null for new."),
            description: S("Specific, measurable, written for the client, e.g. 'Hit 8,000 steps on 5 days a week'."),
            status: { type: "string", enum: ["active", "met", "partly", "not_met"] },
          },
          required: ["id", "description", "status"],
          additionalProperties: false,
        },
        description: "The full list for that block (3-5 usually).",
      },
    },
    false
  ),
  tool(
    "update_coach_note",
    "Edit one of Chirag's coach notes, or mark a flag/suggestion resolved (or open again).",
    {
      note_id: S("The note id from client_details."),
      body: NS("New text, or null to keep."),
      resolved: { type: ["boolean", "null"], description: "True marks it resolved, false re-opens it, null keeps." },
    },
    false
  ),
  tool(
    "update_life_event",
    "Confirm or dismiss a life event (e.g. one the AI suggested), or fix its kind, label or dates.",
    {
      event_id: S("The life event id from client_details."),
      status: { type: ["string", "null"], enum: ["confirmed", "dismissed", null], description: "New status, or null." },
      kind: { type: ["string", "null"], enum: ["travel", "illness", "injury", "festival", "procedure", "work", "moved", "other", null] },
      label: NS("New label, or null."),
      starts_on: NS("YYYY-MM-DD, or null."),
      ends_on: NS("YYYY-MM-DD, '' to clear, or null to keep."),
    },
    false
  ),
  tool("list_templates", "Chirag's 4-week block templates (id, name, level, phase, days per week).", {}),
  tool(
    "set_program_template",
    "Attach a block template to a client's active program (it sets the block's phase, length and days per week used for future drafts). Doesn't create or change any week.",
    { client_id: S("The client's id."), template_id: S("The template id from list_templates.") },
    false
  ),
  tool(
    "add_life_event",
    "Record a life event for a client (coach-only; shown on their charts and given to the AI).",
    {
      client_id: S("The client's id."),
      kind: { type: "string", enum: ["travel", "illness", "injury", "festival", "procedure", "work", "moved", "other"] },
      label: S("Short, e.g. 'Trip to Goa'."),
      starts_on: S("YYYY-MM-DD"),
      ends_on: NS("YYYY-MM-DD, or null."),
    }
  ),
];

type ToolOut = { text: string; action?: ChatAction };

async function draftWeek(admin: Admin, weekId: string) {
  const { data } = await admin.from("weeks").select("id, week_number, status, checkin_questions, programs!inner ( client_id, clients!inner ( name ) )").eq("id", weekId).maybeSingle();
  const w = data as unknown as { id: string; week_number: number; status: string; checkin_questions: unknown; programs: { client_id: string; clients: { name: string } } } | null;
  if (!w) throw new Error("No week with that id.");
  if (w.status !== "draft") throw new Error(`Week ${w.week_number} is live, and live weeks can't be changed from the chat. Chirag can edit it in the app.`);
  return { ...w, clientId: w.programs.client_id, name: w.programs.clients.name, href: `/coach/clients/${w.programs.client_id}/weeks/${w.id}` };
}

async function runTool(admin: Admin, name: string, input: Record<string, unknown>): Promise<ToolOut> {
  const today = istToday();
  switch (name) {
    case "list_clients": {
      const [{ data: clients }, plans, push] = await Promise.all([
        admin.from("clients").select("id, name, status, current_week, phase, nutrition_phase, paid_till, auth_user_id, app_access").neq("status", "completed").order("name"),
        planStatus(today).catch(() => []),
        needsAPush(today).catch(() => []),
      ]);
      const plan = new Map(plans.map((p) => [p.client.id, p]));
      const flags = new Map(push.map((f) => [f.clientId, [...f.signals, ...f.later]]));
      const rows = ((clients ?? []) as { id: string; name: string; status: string; current_week: number | null; phase: string | null; nutrition_phase: string | null; paid_till: string | null; auth_user_id: string | null; app_access: boolean }[]).map((c) => {
        const p = plan.get(c.id);
        return {
          id: c.id, name: c.name, status: c.status, week: c.current_week, phase: c.phase, nutrition: c.nutrition_phase, paid_till: c.paid_till, on_app: c.app_access ? (c.auth_user_id ? "yes" : "invited, not signed in yet") : "no: app access is off, trains from Google Sheets (no app logs expected)",
          plan: p ? { state: p.state, draft_week: p.draft ? { id: p.draft.id, week: p.draft.week_number } : null, next_week_starts: p.due } : null,
          flags: flags.get(c.id) ?? [],
        };
      });
      return { text: JSON.stringify(rows) };
    }
    case "client_details": {
      const clientId = String(input.client_id);
      await syncCallNotes(admin, { clientId, days: 14 }).catch(() => null);
      const { data: draft } = await admin.from("weeks").select("id, programs!inner ( client_id, is_active )").eq("programs.client_id", clientId).eq("programs.is_active", true).eq("status", "draft").order("week_number", { ascending: false }).limit(1).maybeSingle();
      const ctx = await buildContext(admin, clientId, { weeksBack: 4, draftWeekId: (draft as { id: string } | null)?.id });
      return { text: ctx.text };
    }
    case "roster_logging": {
      const days = Math.min(28, Math.max(1, Number(input.days) || 7));
      const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
      const [{ data: clients }, { data: sets }, { data: weights }, { data: fb }] = await Promise.all([
        admin.from("clients").select("id, name").eq("status", "active").eq("app_access", true).not("auth_user_id", "is", null).order("name"),
        admin.from("logged_sets").select("client_id, session_date").gte("session_date", since).limit(20000),
        admin.from("weight_logs").select("client_id, log_date").gte("log_date", since),
        admin.from("weekly_feedback").select("client_id, submitted_at").order("submitted_at", { ascending: false }).limit(500),
      ]);
      const rows = ((clients ?? []) as { id: string; name: string }[]).map((c) => {
        const d = Array.from(new Set(((sets ?? []) as { client_id: string; session_date: string }[]).filter((s) => s.client_id === c.id).map((s) => s.session_date))).sort();
        return {
          name: c.name, id: c.id,
          training_days_logged: d.length, last_training_log: d[d.length - 1] ?? null,
          weigh_ins: ((weights ?? []) as { client_id: string }[]).filter((w) => w.client_id === c.id).length,
          last_check_in: ((fb ?? []) as { client_id: string; submitted_at: string }[]).find((f) => f.client_id === c.id)?.submitted_at.slice(0, 10) ?? null,
        };
      });
      return { text: JSON.stringify({ days, since, note: "Only clients signed in to the app; clients not on the app (or not signed in yet) log elsewhere, so they're left out.", rows }) };
    }
    case "search_exercise_library": {
      const q = String(input.query).replace(/[%_,()]/g, " ").trim();
      const { data } = await admin.from("exercise_library").select("name, pattern, movement, equipment, library_tab").or(`name.ilike.%${q}%,pattern.ilike.%${q}%,movement.ilike.%${q}%`).order("name").limit(40);
      return { text: JSON.stringify(data ?? []) };
    }
    case "update_draft_exercise": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: ex } = await admin.from("exercise_prescriptions").select("id, exercise_name, prescribed_sets, set_plan, sessions!inner ( week_id, label )").eq("id", String(input.exercise_id)).maybeSingle();
      const e = ex as unknown as { id: string; exercise_name: string; prescribed_sets: number | null; set_plan: { reps: string | null; weight: string | null }[] | null; sessions: { week_id: string; label: string } } | null;
      if (!e || e.sessions.week_id !== w.id) throw new Error("That exercise isn't in this draft.");
      const patch: Record<string, unknown> = {};
      if (input.exercise_name != null) {
        patch.exercise_name = String(input.exercise_name).trim();
        const { data: lib } = await admin.from("exercise_library").select("id, name, video_url").ilike("name", String(input.exercise_name).trim()).maybeSingle();
        // Planned exercises always come from the library
        if (!lib) return { text: `"${input.exercise_name}" isn't in Chirag's exercise library, so nothing changed. Use search_exercise_library and pick an exact name.` };
        patch.exercise_name = lib.name;
        patch.exercise_library_id = lib.id;
        patch.video_link = lib.video_url ?? null;
      }
      if (input.sets != null) patch.prescribed_sets = Number(input.sets);
      if (input.reps != null) patch.prescribed_reps = String(input.reps);
      if (input.weight != null) patch.prescribed_weight = String(input.weight);
      if (input.rest != null) patch.prescribed_rest = String(input.rest);
      if (input.instructions != null) patch.instructions = String(input.instructions);
      const plan = input.set_plan as { reps: string | null; weight: string | null }[] | null;
      if (plan != null) {
        if (plan.length) {
          patch.set_plan = plan.slice(0, 12).map((t) => ({ reps: t.reps?.trim() || null, weight: t.weight?.trim() || null }));
          patch.prescribed_sets = Math.min(plan.length, 12);
        } else patch.set_plan = null;
      } else if (e.set_plan?.length) {
        if (input.reps != null || input.weight != null)
          return { text: `${e.exercise_name} is planned set by set (${e.set_plan.length} sets), so a single reps/weight would be hidden. Send set_plan with every set instead (or [] to make every set the same). Nothing changed.` };
        if (input.sets != null) {
          const n = Number(input.sets);
          patch.set_plan = Array.from({ length: n }, (_, i) => e.set_plan![i] ?? e.set_plan![e.set_plan!.length - 1]);
        }
      }
      const warm = input.warmup_sets as { reps: string | null; weight: string | null }[] | null | undefined;
      if (warm != null) patch.warmup_sets = warm.slice(0, 6).map((t) => ({ reps: t.reps?.trim() || null, weight: t.weight?.trim() || null })).filter((t) => t.reps || t.weight);
      if (input.superset != null) patch.superset = String(input.superset).trim().toUpperCase().slice(0, 2) || null;
      if (typeof input.rep_test === "boolean") patch.rep_test = input.rep_test;
      // Chirag's own tick: no rule reason (lib/form-checks)
      if (typeof input.record_video === "boolean") { patch.record_video = input.record_video; patch.video_reason = null; }
      if (!Object.keys(patch).length) return { text: "Nothing to change." };
      const { error } = await admin.from("exercise_prescriptions").update(patch).eq("id", e.id);
      if (error) throw new Error(error.message);
      return { text: `Updated ${e.exercise_name} in ${e.sessions.label} of ${w.name}'s draft Week ${w.week_number}.`, action: { label: `${w.name} W${w.week_number}: changed ${patch.exercise_name ? `${e.exercise_name} → ${patch.exercise_name}` : e.exercise_name}`, href: w.href } };
    }
    case "set_checkin_questions": {
      const w = await draftWeek(admin, String(input.week_id));
      const have = asQuestions(w.checkin_questions);
      const list = (input.questions as { id: string | null; text: string; kind: CheckinKind }[])
        .filter((q) => q.text?.trim())
        .slice(0, 6)
        .map((q) => ({ id: q.id && have.some((h) => h.id === q.id) ? q.id : newQuestionId(), text: q.text.trim(), kind: q.kind }));
      const { error } = await admin.from("weeks").update({ checkin_questions: list }).eq("id", w.id).eq("status", "draft");
      if (error) throw new Error(error.message);
      return { text: `${w.name}'s draft Week ${w.week_number} now has ${list.length} personal check-in question(s).`, action: { label: `${w.name} W${w.week_number}: check-in questions set (${list.length})`, href: w.href } };
    }
    case "add_draft_exercise": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: sess } = await admin.from("sessions").select("id, label, week_id, exercise_prescriptions ( id, order_index )").eq("id", String(input.session_id)).maybeSingle();
      const se = sess as unknown as { id: string; label: string; week_id: string; exercise_prescriptions: { id: string; order_index: number }[] } | null;
      if (!se || se.week_id !== w.id) throw new Error("That session isn't in this draft.");
      const { data: lib } = await admin.from("exercise_library").select("id, name, pattern, video_url").ilike("name", String(input.exercise_name).trim()).maybeSingle();
      if (!lib) return { text: `"${input.exercise_name}" isn't in Chirag's exercise library, so nothing was added. Use search_exercise_library and pick an exact name.` };
      const list = [...se.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index);
      const at = input.after_exercise_id ? list.findIndex((x) => x.id === input.after_exercise_id) + 1 : list.length;
      const pos = at <= 0 ? list.length : at;
      // Make room: everything after the new one moves down one
      for (let i = list.length - 1; i >= pos; i--) await admin.from("exercise_prescriptions").update({ order_index: i + 1 }).eq("id", list[i].id);
      const { error } = await admin.from("exercise_prescriptions").insert({
        session_id: se.id, pattern: lib.pattern ?? "Accessory", exercise_name: lib.name, exercise_library_id: lib.id, video_link: lib.video_url ?? null,
        prescribed_sets: Math.min(12, Math.max(1, Number(input.sets) || 3)), prescribed_reps: String(input.reps), prescribed_weight: input.weight ?? null,
        prescribed_rest: input.rest ?? null, instructions: input.instructions ?? null, order_index: pos,
      });
      if (error) throw new Error(error.message);
      return { text: `Added ${lib.name} to ${se.label}.`, action: { label: `${w.name} W${w.week_number}: added ${lib.name} (${se.label})`, href: w.href } };
    }
    case "remove_draft_exercise": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: ex } = await admin.from("exercise_prescriptions").select("id, exercise_name, sessions!inner ( week_id, label )").eq("id", String(input.exercise_id)).maybeSingle();
      const e = ex as unknown as { id: string; exercise_name: string; sessions: { week_id: string; label: string } } | null;
      if (!e || e.sessions.week_id !== w.id) throw new Error("That exercise isn't in this draft.");
      const { error } = await admin.from("exercise_prescriptions").delete().eq("id", e.id);
      if (error) throw new Error(error.message);
      return { text: `Removed ${e.exercise_name} from ${e.sessions.label}.`, action: { label: `${w.name} W${w.week_number}: removed ${e.exercise_name} (${e.sessions.label})`, href: w.href } };
    }
    case "update_draft_cardio": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: cp } = await admin.from("cardio_prescriptions").select("id, mode, day_number, week_id").eq("id", String(input.cardio_id)).maybeSingle();
      if (!cp || cp.week_id !== w.id) throw new Error("That cardio session isn't in this draft.");
      const patch: Record<string, unknown> = {};
      for (const k of ["mode", "type", "duration", "work_rest", "intensity", "instructions"]) if (input[k] != null) patch[k] = String(input[k]).trim() || null;
      if (patch.mode === null) delete patch.mode; // every session needs a mode
      if (!Object.keys(patch).length) return { text: "Nothing to change." };
      const { error } = await admin.from("cardio_prescriptions").update(patch).eq("id", cp.id);
      if (error) throw new Error(error.message);
      return { text: "Cardio updated.", action: { label: `${w.name} W${w.week_number}: changed cardio${cp.day_number ? ` (day ${cp.day_number})` : ""}`, href: w.href } };
    }
    case "update_draft_mobility": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: m } = await admin.from("mobility_prescriptions").select("id, exercise_name, week_id").eq("id", String(input.mobility_id)).maybeSingle();
      if (!m || m.week_id !== w.id) throw new Error("That mobility drill isn't in this draft.");
      const patch: Record<string, unknown> = {};
      if (input.exercise_name != null) {
        const { data: lib } = await admin.from("exercise_library").select("id, name, video_url").ilike("name", String(input.exercise_name).trim()).maybeSingle();
        if (!lib) return { text: `"${input.exercise_name}" isn't in Chirag's exercise library, so nothing changed. Use search_exercise_library and pick an exact name.` };
        patch.exercise_name = lib.name;
        patch.exercise_library_id = lib.id;
        patch.video_link = lib.video_url ?? null;
      }
      if (input.sets != null) patch.sets = Number(input.sets);
      if (input.reps != null) patch.reps = String(input.reps);
      if (!Object.keys(patch).length) return { text: "Nothing to change." };
      const { error } = await admin.from("mobility_prescriptions").update(patch).eq("id", m.id);
      if (error) throw new Error(error.message);
      return { text: "Mobility updated.", action: { label: `${w.name} W${w.week_number}: changed ${patch.exercise_name ? `${m.exercise_name} → ${patch.exercise_name}` : m.exercise_name}`, href: w.href } };
    }
    case "set_week_details": {
      const w = await draftWeek(admin, String(input.week_id));
      const patch: Record<string, unknown> = {};
      if (input.concerns != null) patch.concerns = String(input.concerns).trim() || null;
      if (input.important_instructions != null) patch.important_instructions = (input.important_instructions as string[]).map((x) => String(x).trim()).filter(Boolean).slice(0, 15);
      if (!Object.keys(patch).length) return { text: "Nothing to change." };
      const { error } = await admin.from("weeks").update(patch).eq("id", w.id).eq("status", "draft");
      if (error) throw new Error(error.message);
      const what = [patch.concerns !== undefined ? "concerns" : null, patch.important_instructions !== undefined ? "important instructions" : null].filter(Boolean).join(" and ");
      return { text: `Updated the ${what}.`, action: { label: `${w.name} W${w.week_number}: ${what} updated`, href: w.href } };
    }
    case "set_new_this_week_note": {
      const w = await draftWeek(admin, String(input.week_id));
      const note = input.note == null ? null : String(input.note).trim() || null;
      const { error } = await admin.from("weeks").update({ client_note: note }).eq("id", w.id).eq("status", "draft");
      if (error) throw new Error(error.message);
      return { text: note ? "Note set." : "Note cleared.", action: { label: `${w.name} W${w.week_number}: "New this week" note ${note ? "set" : "cleared"}`, href: w.href } };
    }
    case "add_coach_note": {
      const clientId = String(input.client_id);
      const { data: c } = await admin.from("clients").select("name").eq("id", clientId).maybeSingle();
      if (!c) throw new Error("No client with that id.");
      const { error } = await admin.from("coach_notes").insert({ client_id: clientId, kind: "timeline", body: String(input.body).trim(), source: "Ask AI" }); // same kind as notes typed on the client page
      if (error) throw new Error(error.message);
      return { text: "Note added.", action: { label: `${c.name}: coach note added`, href: `/coach/clients/${clientId}?tab=profile&view=notes` } };
    }
    case "update_client_settings": {
      const clientId = String(input.client_id);
      const { data: c } = await admin.from("clients").select("name").eq("id", clientId).maybeSingle();
      if (!c) throw new Error("No client with that id.");
      const pick = (v: unknown, allowed: string[]) => {
        if (v == null) return undefined;
        if (!allowed.includes(String(v))) throw new Error(`"${v}" isn't one of: ${allowed.join(", ")}.`);
        return String(v);
      };
      const patch: Record<string, unknown> = {};
      const level = pick(input.training_level, ["Beginner", "Intermediate", "Advanced"]);
      const phase = pick(input.phase, ["Muscular Endurance", "Hypertrophy", "Strength", "Power", "Rehab", "Maintenance"]);
      const nutrition = pick(input.nutrition_phase, ["Calorie Deficit", "Maintenance", "Calorie Surplus"]);
      if (level) patch.training_status = level;
      if (phase) patch.phase = phase;
      if (nutrition) patch.nutrition_phase = nutrition;
      if (input.target_weight != null) {
        const w = Number(input.target_weight);
        if (!(w > 20 && w < 400)) throw new Error("Target weight looks wrong.");
        patch.target_weight = w;
      }
      if (typeof input.main_goal === "string" && input.main_goal.trim()) patch.main_goal = input.main_goal.trim().slice(0, 300);
      if (!Object.keys(patch).length) throw new Error("Nothing to change: give at least one field.");
      const { error } = await admin.from("clients").update(patch).eq("id", clientId);
      if (error) throw new Error(error.message);
      const said = Object.entries(patch).map(([k, v]) => `${k.replace("training_status", "level").replace("_", " ")} ${v}`).join(", ");
      return { text: `Saved: ${said}.`, action: { label: `${c.name}: ${said}`, href: `/coach/clients/${clientId}?tab=profile&view=details` } };
    }
    case "set_nutrition_targets": {
      const clientId = String(input.client_id);
      const { data: c } = await admin.from("clients").select("name, timezone").eq("id", clientId).maybeSingle();
      if (!c) throw new Error("No client with that id.");
      const { data: cur } = await admin.from("nutrition_targets").select("goal, calories_min, calories_max, protein_g, protein_max, carbs_g, carbs_max, fat_min, fat_max, fiber_g, fiber_max").eq("client_id", clientId).order("effective_from", { ascending: false }).limit(1).maybeSingle();
      const keys = ["calories_min", "calories_max", "protein_g", "protein_max", "carbs_g", "carbs_max", "fat_min", "fat_max", "fiber_g", "fiber_max"] as const;
      const row: Record<string, unknown> = { goal: typeof input.goal === "string" && input.goal.trim() ? input.goal.trim().slice(0, 60) : (cur?.goal ?? null) };
      for (const k of keys) {
        const v = input[k];
        if (v != null && !(Number(v) >= 0 && Number(v) < 10000)) throw new Error(`${k} looks wrong.`);
        row[k] = v != null ? Math.round(Number(v)) : ((cur as Record<string, unknown> | null)?.[k] ?? null);
      }
      if (row.calories_min != null && row.calories_max != null && Number(row.calories_min) > Number(row.calories_max)) throw new Error("calories_min is above calories_max.");
      for (const [lo, hi] of [["fat_min", "fat_max"], ["protein_g", "protein_max"], ["carbs_g", "carbs_max"], ["fiber_g", "fiber_max"]] as const) {
        if (row[lo] != null && row[hi] != null && Number(row[lo]) > Number(row[hi])) throw new Error(`${lo} is above ${hi}.`);
      }
      const from = new Intl.DateTimeFormat("en-CA", { timeZone: (c.timezone as string) || "Asia/Kolkata" }).format(new Date());
      const { error } = await admin.from("nutrition_targets").upsert({ client_id: clientId, effective_from: from, ...row }, { onConflict: "client_id,effective_from" });
      if (error) throw new Error(error.message);
      const kcal = row.calories_min === row.calories_max ? `${row.calories_min}` : `${row.calories_min}-${row.calories_max}`;
      const fat = row.fat_min === row.fat_max ? `${row.fat_min}` : `${row.fat_min}-${row.fat_max}`;
      const rg = (lo: unknown, hi: unknown) => (lo === hi || hi == null ? `${lo ?? "–"}` : lo == null ? `up to ${hi}` : `${lo}-${hi}`);
      const said = `${kcal} kcal, ${rg(row.protein_g, row.protein_max)} g protein, ${rg(row.carbs_g, row.carbs_max)} g carbs, ${fat} g fat, ${rg(row.fiber_g, row.fiber_max)} g fiber`;
      return { text: `Nutrition targets saved from ${from}: ${said}.`, action: { label: `${c.name}: targets ${said}`, href: `/coach/clients/${clientId}?tab=profile&view=details` } };
    }
    case "add_health_item": {
      const clientId = String(input.client_id);
      const { data: c } = await admin.from("clients").select("name").eq("id", clientId).maybeSingle();
      if (!c) throw new Error("No client with that id.");
      const condition = String(input.condition ?? "").trim();
      if (!condition) throw new Error("Say what the condition is.");
      const status = ["Active", "Unverified", "Resolved"].includes(String(input.status)) ? String(input.status) : "Unverified";
      const txt = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
      const { error } = await admin.from("health_restrictions").insert({
        client_id: clientId, condition: condition.slice(0, 300), status,
        programming_notes: txt(input.programming_notes, 1000), client_label: txt(input.client_label, 80), client_explanation: txt(input.client_explanation, 300),
        // Clients only see what Chirag has approved: he ticks "show to client" himself
        show_to_client: false,
        last_confirmed: status === "Active" ? today : null,
      });
      if (error) throw new Error(error.message);
      return { text: `Added to the health register (${status}, not shown to the client yet).`, action: { label: `${c.name}: health register + ${condition.slice(0, 60)}`, href: `/coach/clients/${clientId}?tab=profile&view=notes` } };
    }
    case "update_health_item": {
      const { data: r } = await admin.from("health_restrictions").select("id, client_id, condition, clients ( name )").eq("id", String(input.item_id)).maybeSingle();
      if (!r) throw new Error("No health register item with that id.");
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof input.condition === "string" && input.condition.trim()) patch.condition = input.condition.trim().slice(0, 300);
      if (input.status != null) {
        if (!["Active", "Unverified", "Resolved"].includes(String(input.status))) throw new Error("Status must be Active, Unverified or Resolved.");
        patch.status = String(input.status);
      }
      if (typeof input.programming_notes === "string") patch.programming_notes = input.programming_notes.trim().slice(0, 1000) || null;
      if (input.confirmed_today === true) patch.last_confirmed = today;
      if (Object.keys(patch).length === 1) throw new Error("Nothing to change.");
      const { error } = await admin.from("health_restrictions").update(patch).eq("id", r.id);
      if (error) throw new Error(error.message);
      const name = (r.clients as unknown as { name: string } | null)?.name ?? "Client";
      return { text: "Health register item updated.", action: { label: `${name}: ${String(patch.condition ?? r.condition).slice(0, 60)} updated`, href: `/coach/clients/${r.client_id}?tab=profile&view=notes` } };
    }
    case "add_goal": {
      const clientId = String(input.client_id);
      const { data: c } = await admin.from("clients").select("name").eq("id", clientId).maybeSingle();
      if (!c) throw new Error("No client with that id.");
      const description = String(input.description ?? "").trim();
      if (!description) throw new Error("Say what the goal is.");
      const txt = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
      const { data: last } = await admin.from("goal_entries").select("order_index").eq("client_id", clientId).order("order_index", { ascending: false }).limit(1).maybeSingle();
      const { error } = await admin.from("goal_entries").insert({
        client_id: clientId, description: description.slice(0, 300), target_value: txt(input.target_value, 80),
        horizon: ["short", "intermediate", "long"].includes(String(input.horizon)) ? String(input.horizon) : null,
        category: txt(input.category, 60),
        status: GOAL_STATUS.includes(String(input.status)) ? String(input.status) : "In progress",
        order_index: ((last?.order_index as number | undefined) ?? -1) + 1,
      });
      if (error) throw new Error(error.message);
      return { text: "Goal added.", action: { label: `${c.name}: goal + ${description.slice(0, 60)}`, href: `/coach/clients/${clientId}?tab=profile` } };
    }
    case "update_goal": {
      const { data: g } = await admin.from("goal_entries").select("id, client_id, description, clients ( name )").eq("id", String(input.goal_id)).maybeSingle();
      if (!g) throw new Error("No goal with that id.");
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      const set = (k: string, n: number) => { if (typeof input[k] === "string" && (input[k] as string).trim()) patch[k] = (input[k] as string).trim().slice(0, n); };
      set("description", 300); set("target_value", 80); set("category", 60); set("evidence", 500);
      if (input.horizon != null) {
        if (!["short", "intermediate", "long"].includes(String(input.horizon))) throw new Error("Horizon must be short, intermediate or long.");
        patch.horizon = String(input.horizon);
      }
      if (input.status != null) {
        if (!GOAL_STATUS.includes(String(input.status))) throw new Error(`Status must be one of ${GOAL_STATUS.join(", ")}.`);
        patch.status = String(input.status);
      }
      if (Object.keys(patch).length === 1) throw new Error("Nothing to change.");
      const { error } = await admin.from("goal_entries").update(patch).eq("id", g.id);
      if (error) throw new Error(error.message);
      const name = (g.clients as unknown as { name: string } | null)?.name ?? "Client";
      return { text: "Goal updated.", action: { label: `${name}: goal "${String(patch.description ?? g.description).slice(0, 50)}"${patch.status ? ` → ${patch.status}` : " updated"}`, href: `/coach/clients/${g.client_id}?tab=profile` } };
    }
    case "remove_goal": {
      const { data: g } = await admin.from("goal_entries").select("id, client_id, description, clients ( name )").eq("id", String(input.goal_id)).maybeSingle();
      if (!g) throw new Error("No goal with that id.");
      const { error } = await admin.from("goal_entries").delete().eq("id", g.id);
      if (error) throw new Error(error.message);
      const name = (g.clients as unknown as { name: string } | null)?.name ?? "Client";
      return { text: `Goal removed: ${g.description}`, action: { label: `${name}: goal removed (${String(g.description).slice(0, 50)})`, href: `/coach/clients/${g.client_id}?tab=profile` } };
    }
    case "move_draft_exercise": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: ex } = await admin.from("exercise_prescriptions").select("id, exercise_name, session_id, sessions!inner ( week_id )").eq("id", String(input.exercise_id)).maybeSingle();
      const e = ex as unknown as { id: string; exercise_name: string; session_id: string; sessions: { week_id: string } } | null;
      if (!e || e.sessions.week_id !== w.id) throw new Error("That exercise isn't in this draft.");
      const to = input.session_id ? String(input.session_id) : e.session_id;
      const { data: sess } = await admin.from("sessions").select("id, label, week_id, exercise_prescriptions ( id, order_index )").eq("id", to).maybeSingle();
      const se = sess as unknown as { id: string; label: string; week_id: string; exercise_prescriptions: { id: string; order_index: number }[] } | null;
      if (!se || se.week_id !== w.id) throw new Error("That session isn't in this draft.");
      const list = se.exercise_prescriptions.filter((x) => x.id !== e.id).sort((a, b) => a.order_index - b.order_index).map((x) => x.id);
      const after = input.after_exercise_id ? list.indexOf(String(input.after_exercise_id)) : -1;
      if (input.after_exercise_id && after < 0) throw new Error("after_exercise_id isn't in that session.");
      list.splice(after + 1, 0, e.id);
      if (to !== e.session_id) {
        const { error } = await admin.from("exercise_prescriptions").update({ session_id: to }).eq("id", e.id);
        if (error) throw new Error(error.message);
      }
      for (const [i, id] of list.entries()) await admin.from("exercise_prescriptions").update({ order_index: i }).eq("id", id);
      return { text: `Moved ${e.exercise_name} (now number ${after + 2} in ${se.label}).`, action: { label: `${w.name} W${w.week_number}: moved ${e.exercise_name} (${se.label})`, href: w.href } };
    }
    case "add_draft_cardio": {
      const w = await draftWeek(admin, String(input.week_id));
      const mode = String(input.mode ?? "").trim();
      if (!mode) throw new Error("Say what kind of cardio (mode).");
      const day = input.day_number == null ? null : Number(input.day_number);
      if (day != null && !(day >= 1 && day <= 7)) throw new Error("Day must be 1-7.");
      const { count } = await admin.from("cardio_prescriptions").select("id", { count: "exact", head: true }).eq("week_id", w.id);
      const t = (k: string) => (typeof input[k] === "string" && (input[k] as string).trim() ? (input[k] as string).trim() : null);
      const { error } = await admin.from("cardio_prescriptions").insert({ week_id: w.id, day_number: day, mode, type: t("type"), duration: t("duration"), work_rest: t("work_rest"), intensity: t("intensity"), instructions: t("instructions"), order_index: count ?? 0 });
      if (error) throw new Error(error.message);
      return { text: "Cardio added.", action: { label: `${w.name} W${w.week_number}: added cardio ${mode}${day ? ` (day ${day})` : ""}`, href: w.href } };
    }
    case "remove_draft_cardio": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: cp } = await admin.from("cardio_prescriptions").select("id, mode, week_id").eq("id", String(input.cardio_id)).maybeSingle();
      if (!cp || cp.week_id !== w.id) throw new Error("That cardio session isn't in this draft.");
      const { error } = await admin.from("cardio_prescriptions").delete().eq("id", cp.id);
      if (error) throw new Error(error.message);
      return { text: "Cardio removed.", action: { label: `${w.name} W${w.week_number}: removed cardio ${cp.mode}`, href: w.href } };
    }
    case "add_draft_mobility": {
      const w = await draftWeek(admin, String(input.week_id));
      const set = String(input.set_label) === "B" ? "B" : "A";
      const { data: lib } = await admin.from("exercise_library").select("id, name, video_url").ilike("name", String(input.exercise_name).trim()).maybeSingle();
      if (!lib) return { text: `"${input.exercise_name}" isn't in Chirag's exercise library, so nothing was added. Use search_exercise_library and pick an exact name.` };
      const { data: same } = await admin.from("mobility_prescriptions").select("order_index, set_note").eq("week_id", w.id).eq("set_label", set).order("order_index", { ascending: false });
      const rows = (same ?? []) as { order_index: number; set_note: string | null }[];
      const { error } = await admin.from("mobility_prescriptions").insert({
        week_id: w.id, set_label: set, set_note: rows[0]?.set_note ?? null, exercise_name: lib.name, exercise_library_id: lib.id, video_link: lib.video_url ?? null,
        sets: input.sets == null ? null : Number(input.sets), reps: typeof input.reps === "string" ? input.reps.trim() || null : null, order_index: (rows[0]?.order_index ?? -1) + 1,
      });
      if (error) throw new Error(error.message);
      return { text: `Added ${lib.name} to mobility set ${set}.`, action: { label: `${w.name} W${w.week_number}: added ${lib.name} (mobility ${set})`, href: w.href } };
    }
    case "remove_draft_mobility": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: m } = await admin.from("mobility_prescriptions").select("id, exercise_name, week_id").eq("id", String(input.mobility_id)).maybeSingle();
      if (!m || m.week_id !== w.id) throw new Error("That mobility drill isn't in this draft.");
      const { error } = await admin.from("mobility_prescriptions").delete().eq("id", m.id);
      if (error) throw new Error(error.message);
      return { text: `Removed ${m.exercise_name}.`, action: { label: `${w.name} W${w.week_number}: removed ${m.exercise_name} (mobility)`, href: w.href } };
    }
    case "set_draft_schedule": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: ss } = await admin.from("sessions").select("id, label").eq("week_id", w.id);
      const label = new Map(((ss ?? []) as { id: string; label: string }[]).map((x) => [x.id, x.label]));
      const days = (input.days as { day_number: number; session_id: string | null; mobility_set: string | null }[]) ?? [];
      const rows = Array.from({ length: 7 }, (_, i) => {
        const d = days.find((x) => Number(x.day_number) === i + 1);
        if (d?.session_id && !label.has(d.session_id)) throw new Error(`Day ${i + 1}: that session isn't in this draft.`);
        return { week_id: w.id, day_number: i + 1, session_id: d?.session_id ?? null, mobility_set: d?.mobility_set === "A" || d?.mobility_set === "B" ? d.mobility_set : null };
      });
      const { error } = await admin.from("schedule_days").upsert(rows, { onConflict: "week_id,day_number" });
      if (error) throw new Error(error.message);
      const said = rows.map((r) => `D${r.day_number}: ${r.session_id ? label.get(r.session_id) : "rest"}${r.mobility_set ? ` + mob ${r.mobility_set}` : ""}`).join("; ");
      return { text: `Schedule set: ${said}.`, action: { label: `${w.name} W${w.week_number}: schedule changed`, href: w.href } };
    }
    case "add_draft_session": {
      const w = await draftWeek(admin, String(input.week_id));
      const label = String(input.label ?? "").trim().slice(0, 60);
      if (!label) throw new Error("Give the session a name.");
      const { data: ss } = await admin.from("sessions").select("order_index, warmup, cooldown").eq("week_id", w.id).order("order_index", { ascending: false });
      const last = ((ss ?? []) as { order_index: number; warmup: string | null; cooldown: string | null }[])[0];
      const { data: row, error } = await admin.from("sessions").insert({ week_id: w.id, label, order_index: (last?.order_index ?? -1) + 1, warmup: last?.warmup ?? null, cooldown: last?.cooldown ?? null }).select("id").single();
      if (error) throw new Error(error.message);
      return { text: `Added session "${label}" (id ${row.id}). It has no exercises and no day yet.`, action: { label: `${w.name} W${w.week_number}: added session ${label}`, href: w.href } };
    }
    case "rename_draft_session": {
      const w = await draftWeek(admin, String(input.week_id));
      const label = String(input.label ?? "").trim().slice(0, 60);
      if (!label) throw new Error("Give the new name.");
      const { data, error } = await admin.from("sessions").update({ label }).eq("id", String(input.session_id)).eq("week_id", w.id).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error("That session isn't in this draft.");
      return { text: `Renamed to "${label}".`, action: { label: `${w.name} W${w.week_number}: session renamed ${label}`, href: w.href } };
    }
    case "remove_draft_session": {
      const w = await draftWeek(admin, String(input.week_id));
      const { data: se } = await admin.from("sessions").select("id, label, week_id").eq("id", String(input.session_id)).maybeSingle();
      if (!se || se.week_id !== w.id) throw new Error("That session isn't in this draft.");
      const { count } = await admin.from("logged_sets").select("id, exercise_prescriptions!inner ( session_id )", { count: "exact", head: true }).eq("exercise_prescriptions.session_id", se.id);
      if (count) throw new Error("The client has already logged sets in that session, so it can't be removed.");
      const { error } = await admin.from("sessions").delete().eq("id", se.id);
      if (error) throw new Error(error.message);
      return { text: `Removed ${se.label}. Its day in the schedule is now a rest day.`, action: { label: `${w.name} W${w.week_number}: removed session ${se.label}`, href: w.href } };
    }
    case "set_block_targets": {
      const clientId = String(input.client_id);
      const { data: c } = await admin.from("clients").select("name").eq("id", clientId).maybeSingle();
      if (!c) throw new Error("No client with that id.");
      const fromWeek = Number(input.from_week);
      if (!Number.isInteger(fromWeek) || fromWeek < 1) throw new Error("from_week must be a week number.");
      const ok = ["active", "met", "partly", "not_met"];
      const items = ((input.targets as { id: string | null; description: string; status: string }[]) ?? []).filter((t) => t.description?.trim()).slice(0, 8);
      const { data: existing } = await admin.from("block_targets").select("id").eq("client_id", clientId).eq("from_week", fromWeek);
      const have = new Set(((existing ?? []) as { id: string }[]).map((e) => e.id));
      const keep = new Set(items.map((t) => t.id).filter((id): id is string => !!id && have.has(id)));
      const drop = Array.from(have).filter((id) => !keep.has(id));
      if (drop.length) {
        const { error } = await admin.from("block_targets").delete().in("id", drop);
        if (error) throw new Error(error.message);
      }
      if (items.length) {
        const { error } = await admin.from("block_targets").upsert(
          items.map((t, n) => ({ ...(t.id && keep.has(t.id) ? { id: t.id } : {}), client_id: clientId, from_week: fromWeek, description: t.description.trim().slice(0, 300), status: ok.includes(t.status) ? t.status : "active", order_index: n }))
        );
        if (error) throw new Error(error.message);
      }
      return { text: `Block targets from week ${fromWeek}: ${items.length} set.`, action: { label: `${c.name}: block targets from W${fromWeek} (${items.length})`, href: `/coach/clients/${clientId}?tab=profile` } };
    }
    case "update_coach_note": {
      const { data: n } = await admin.from("coach_notes").select("id, client_id, body, clients ( name )").eq("id", String(input.note_id)).maybeSingle();
      if (!n) throw new Error("No coach note with that id.");
      const patch: Record<string, unknown> = {};
      if (typeof input.body === "string" && input.body.trim()) patch.body = input.body.trim().slice(0, 4000);
      if (typeof input.resolved === "boolean") patch.resolved_at = input.resolved ? new Date().toISOString() : null;
      if (!Object.keys(patch).length) throw new Error("Nothing to change.");
      const { error } = await admin.from("coach_notes").update(patch).eq("id", n.id);
      if (error) throw new Error(error.message);
      const name = (n.clients as unknown as { name: string } | null)?.name ?? "Client";
      const what = patch.resolved_at !== undefined ? (patch.resolved_at ? "resolved" : "re-opened") : "edited";
      return { text: `Note ${what}.`, action: { label: `${name}: note ${what} (${String(n.body).slice(0, 50)})`, href: `/coach/clients/${n.client_id}?tab=profile&view=notes` } };
    }
    case "update_life_event": {
      const { data: e } = await admin.from("life_events").select("id, client_id, label, starts_on, ends_on, clients ( name )").eq("id", String(input.event_id)).maybeSingle();
      if (!e) throw new Error("No life event with that id.");
      const patch: Record<string, unknown> = {};
      const date = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
      if (input.status != null) {
        if (!["confirmed", "dismissed"].includes(String(input.status))) throw new Error("Status must be confirmed or dismissed.");
        patch.status = String(input.status);
      }
      if (input.kind != null) patch.kind = String(input.kind);
      if (typeof input.label === "string" && input.label.trim()) patch.label = input.label.trim().slice(0, 80);
      if (input.starts_on != null) { if (!date(input.starts_on)) throw new Error("starts_on must be YYYY-MM-DD."); patch.starts_on = input.starts_on; }
      if (input.ends_on === "") patch.ends_on = null;
      else if (input.ends_on != null) { if (!date(input.ends_on)) throw new Error("ends_on must be YYYY-MM-DD."); patch.ends_on = input.ends_on; }
      const start = String(patch.starts_on ?? e.starts_on);
      const end = patch.ends_on !== undefined ? (patch.ends_on as string | null) : (e.ends_on as string | null);
      if (end && end < start) throw new Error("The end date is before the start.");
      if (!Object.keys(patch).length) throw new Error("Nothing to change.");
      const { error } = await admin.from("life_events").update(patch).eq("id", e.id);
      if (error) throw new Error(error.message);
      const name = (e.clients as unknown as { name: string } | null)?.name ?? "Client";
      return { text: "Life event updated.", action: { label: `${name}: ${String(patch.label ?? e.label)}${patch.status ? ` ${patch.status}` : " updated"}`, href: `/coach/clients/${e.client_id}?tab=profile&view=notes` } };
    }
    case "list_templates": {
      const { data } = await admin.from("templates").select("id, name, level, phase, days_per_week").order("level").order("phase").order("days_per_week");
      return { text: JSON.stringify(data ?? []) };
    }
    case "set_program_template": {
      const clientId = String(input.client_id);
      const [{ data: c }, { data: tpl }, { data: prog }] = await Promise.all([
        admin.from("clients").select("name").eq("id", clientId).maybeSingle(),
        admin.from("templates").select("id, name, level, phase, days_per_week").eq("id", String(input.template_id)).maybeSingle(),
        admin.from("programs").select("id").eq("client_id", clientId).eq("is_active", true).maybeSingle(),
      ]);
      if (!c) throw new Error("No client with that id.");
      if (!tpl) throw new Error("No template with that id: use list_templates.");
      if (!prog) throw new Error(`${c.name} has no active program yet. Chirag starts one from a template on their Program tab.`);
      const { error } = await admin.from("programs").update({ template_id: tpl.id, template_base: tpl.level, current_phase: tpl.phase, days_per_week: tpl.days_per_week }).eq("id", prog.id);
      if (error) throw new Error(error.message);
      return { text: `${c.name}'s program now follows "${tpl.name}".`, action: { label: `${c.name}: template ${tpl.name}`, href: `/coach/clients/${clientId}?tab=program` } };
    }
    case "add_life_event": {
      const clientId = String(input.client_id);
      const { data: c } = await admin.from("clients").select("name").eq("id", clientId).maybeSingle();
      if (!c) throw new Error("No client with that id.");
      const ok = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
      if (!ok(input.starts_on) || (input.ends_on != null && !ok(input.ends_on))) throw new Error("Dates must be YYYY-MM-DD.");
      const { error } = await admin.from("life_events").insert({
        client_id: clientId, kind: String(input.kind), label: String(input.label).slice(0, 80), starts_on: input.starts_on, ends_on: input.ends_on ?? null, status: "confirmed", source: "coach (Ask AI)",
      });
      if (error) throw new Error(error.message);
      return { text: "Life event added.", action: { label: `${c.name}: life event "${input.label}"`, href: `/coach/clients/${clientId}?tab=profile&view=overview` } };
    }
  }
  throw new Error(`Unknown tool ${name}`);
}

/** Opening context when Chirag starts a chat from a draft's AI review. */
async function reviewIntro(admin: Admin, weekId: string) {
  const w = await draftWeek(admin, weekId);
  const { data: d } = await admin.from("ai_drafts").select("payload, created_at").eq("week_id", weekId).eq("kind", "week_plan").eq("status", "proposed").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const r = (d?.payload ?? null) as { overall?: string; flags?: string[] } | null;
  return [
    `(Chirag opened this chat from the AI review of ${w.name}'s DRAFT Week ${w.week_number}: client id ${w.clientId}, draft week id ${w.id}. Use client_details for the draft's item ids before changing anything.`,
    r?.overall ? `Your review's summary: ${r.overall}` : null,
    r?.flags?.length ? `Your review's "Check these" items:\n${r.flags.map((f, i) => `${i + 1}. ${f}`).join("\n")}` : null,
    ")",
  ].filter(Boolean).join("\n") + "\n";
}

export function costOf(u: Anthropic.Beta.BetaUsage) {
  return (
    ((u.input_tokens ?? 0) * PRICE.input +
      (u.output_tokens ?? 0) * PRICE.output +
      (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead) /
    1e6
  );
}

export async function spentThisMonth(admin: Admin) {
  // Ask AI only: reading files is logged here too, but has no cap
  const { data } = await admin.from("coach_ai_usage").select("cost_usd").gte("created_at", monthStartIST()).is("usage->>feature", null);
  return ((data ?? []) as { cost_usd: number }[]).reduce((a, r) => a + Number(r.cost_usd), 0);
}

/**
 * Thinking from earlier turns is left out of the request. Each thinking block
 * is tied to the instructions and tools it was made with, so after an update
 * to either, an older chat failed with "The block is bound to a different
 * conversation" (7 Dec). Only the current turn's thinking is needed.
 */
function forRequest(messages: Anthropic.Beta.BetaMessageParam[], turnStart: number): Anthropic.Beta.BetaMessageParam[] {
  return messages.map((m, i) => {
    if (i >= turnStart || m.role !== "assistant" || !Array.isArray(m.content)) return m;
    const content = m.content.filter((b) => b.type !== "thinking" && b.type !== "redacted_thinking");
    return { ...m, content: content.length ? content : [{ type: "text" as const, text: "(no reply)" }] };
  });
}

/** One turn: Chirag's message in, the AI's answer (after any lookups and draft changes) out. */
export async function chatTurn(admin: Admin, opts: { chatId?: string | null; clientId?: string | null; weekId?: string | null; text: string }) {
  const cap = monthlyCap();
  if ((await spentThisMonth(admin)) >= cap) throw new Error(`This month's Ask AI limit ($${cap}) is used up. It resets on the 1st, or raise COACH_AI_MONTHLY_USD on Vercel.`);

  let chat: { id: string; messages: Anthropic.Beta.BetaMessageParam[]; display: DisplayEntry[]; cost_usd: number; client_id: string | null; week_id?: string | null };
  if (opts.chatId) {
    const { data, error } = await admin.from("coach_ai_chats").select("id, messages, display, cost_usd, client_id").eq("id", opts.chatId).single();
    if (error || !data) throw new Error("Chat not found.");
    chat = data as typeof chat;
  } else {
    const { data, error } = await admin.from("coach_ai_chats").insert({ title: opts.text.trim().slice(0, 60), client_id: opts.clientId ?? null, ...(opts.weekId ? { week_id: opts.weekId } : {}) }).select("id, messages, display, cost_usd, client_id").single();
    if (error || !data) throw new Error(error?.message ?? "Couldn't start the chat.");
    chat = data as typeof chat;
  }

  const messages = [...chat.messages];
  let intro = "";
  if (!messages.length && chat.client_id) {
    const { data: c } = await admin.from("clients").select("name").eq("id", chat.client_id).maybeSingle();
    if (c) intro = `(Chirag opened this chat from ${c.name}'s page; client id ${chat.client_id}.)\n`;
  }
  if (!messages.length && opts.weekId) intro = await reviewIntro(admin, opts.weekId).catch(() => intro);
  messages.push({ role: "user", content: `[Today: ${istToday()} (IST)]\n${intro}${opts.text.trim()}` });
  const turnStart = messages.length - 1;
  const display: DisplayEntry[] = [...chat.display, { role: "user", text: opts.text.trim(), at: new Date().toISOString() }];
  const actions: ChatAction[] = [];
  let cost = 0;
  let answer = "";

  const save = async () => {
    await admin.from("coach_ai_chats").update({ messages, display, cost_usd: Number(chat.cost_usd) + cost, updated_at: new Date().toISOString() }).eq("id", chat.id);
  };

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      if (step > 0 && (await spentThisMonth(admin)) >= cap) {
        answer = `I stopped there: this month's Ask AI limit ($${cap}) is used up.`;
        break;
      }
      const msg = await getClient()
        .beta.messages.stream({
          model: AI_MODEL,
          max_tokens: 32000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          thinking: { type: "adaptive" },
          output_config: { effort: "medium" },
          cache_control: { type: "ephemeral" },
          system: [
            { type: "text", text: SYSTEM },
            { type: "text", text: CHAT_RULES, cache_control: { type: "ephemeral" } },
          ],
          tools: TOOLS,
          messages: forRequest(messages, turnStart),
        })
        .finalMessage();
      const c = costOf(msg.usage);
      cost += c;
      await admin.from("coach_ai_usage").insert({ chat_id: chat.id, usage: msg.usage as unknown as object, cost_usd: c });
      messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.BetaContentBlockParam[] });

      if (msg.stop_reason === "refusal") {
        answer = "Claude declined to answer that one. Try asking another way.";
        break;
      }
      if (msg.stop_reason === "pause_turn") continue;
      const uses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (msg.stop_reason !== "tool_use" || !uses.length) {
        answer = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
        if (msg.stop_reason === "max_tokens") answer += "\n\n(The answer was cut off. Ask me to continue.)";
        break;
      }
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const u of uses) {
        try {
          const out = await runTool(admin, u.name, (u.input ?? {}) as Record<string, unknown>);
          if (out.action) actions.push(out.action);
          results.push({ type: "tool_result", tool_use_id: u.id, content: out.text });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: u.id, is_error: true, content: (e as Error).message });
        }
      }
      messages.push({ role: "user", content: results });
      if (step === MAX_STEPS - 1) answer = "I've done a lot of lookups on this one and stopped. Ask me to continue if you need more.";
    }
  } catch (e) {
    answer = `Something went wrong: ${e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : (e as Error).message}`;
    // Keep the history valid: a trailing tool_use needs its results before the next turn
    const last = messages[messages.length - 1];
    if (last?.role === "assistant" && Array.isArray(last.content) && last.content.some((b) => (b as { type: string }).type === "tool_use")) {
      messages.push({
        role: "user",
        content: (last.content as { type: string; id?: string }[]).filter((b) => b.type === "tool_use").map((b) => ({ type: "tool_result" as const, tool_use_id: b.id!, is_error: true, content: "Interrupted." })),
      });
    }
  }

  display.push({ role: "assistant", text: answer || "(No answer.)", actions: actions.length ? actions : undefined, at: new Date().toISOString() });
  await save();
  return { chatId: chat.id, answer, actions, cost };
}
