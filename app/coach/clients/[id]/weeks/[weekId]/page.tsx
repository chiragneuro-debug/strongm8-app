import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCoachClient, getFullWeek, getProgram } from "@/lib/coach";
import type { EditableWeek, PrevWeekForCompare } from "@/lib/program-actions";
import WeekEditor from "@/components/coach/week-editor";
import type { AiDraft } from "@/components/coach/ai";
import type { WeekReview } from "@/lib/ai/tasks";
import { asQuestions } from "@/lib/checkin";

export default async function WeekEditorPage({ params }: { params: { id: string; weekId: string } }) {
  const [client, week] = await Promise.all([getCoachClient(params.id), getFullWeek(params.weekId)]);
  if (!client || !week) notFound();
  const supabase = createClient();
  const { weeks } = await getProgram(client.id);
  const prevRow = [...weeks].reverse().find((w) => w.week_number < week.week_number);
  const prevWeek = prevRow ? await getFullWeek(prevRow.id) : null;

  const [{ data: library }, { data: notes }, { data: template }, loggedRes, { data: aiReview }] = await Promise.all([
    supabase.from("exercise_library").select("id, name, pattern, video_url, library_tab").order("name"),
    supabase.from("coach_notes").select("id, body").eq("week_id", week.id).eq("kind", "suggestion").is("resolved_at", null),
    week.template_id ? supabase.from("templates").select("name").eq("id", week.template_id).maybeSingle() : Promise.resolve({ data: null }),
    (() => {
      const ids = week.sessions.flatMap((s) => s.exercise_prescriptions.map((e) => e.id));
      return ids.length
        ? supabase.from("logged_sets").select("exercise_prescription_id").in("exercise_prescription_id", ids)
        : Promise.resolve({ data: [] as { exercise_prescription_id: string }[] });
    })(),
    supabase.from("ai_drafts").select("id, status, payload, error, created_at").eq("week_id", week.id).eq("kind", "week_plan").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const editable: EditableWeek = {
    id: week.id,
    week_number: week.week_number,
    phase_label: week.phase_label,
    start_date: week.start_date,
    concerns: week.concerns,
    warmup_notes: week.warmup_notes,
    important_instructions: week.important_instructions,
    client_note: week.client_note,
    checkin_questions: asQuestions(week.checkin_questions),
    sessions: week.sessions.map((s) => ({
      id: s.id, label: s.label, order_index: s.order_index, warmup: s.warmup, cooldown: s.cooldown,
      // Exercises the client added while logging stay out of the editor (shown in the week review instead)
      exercises: s.exercise_prescriptions.filter((e) => !e.added_by_client).map(({ session_id: _sid, added_by_client: _a, ...e }) => e),
    })),
    schedule: Array.from({ length: 7 }, (_, i) => {
      const d = week.schedule.find((x) => x.day_number === i + 1);
      return { day_number: i + 1, mobility_set: d?.mobility_set ?? null, session_id: d?.session_id ?? null };
    }),
    cardio: week.cardio.map((c) => ({ ...c })),
    mobility: week.mobility.map((m) => ({ ...m })),
  };

  const prev: PrevWeekForCompare = prevWeek
    ? {
        exercises: prevWeek.sessions.flatMap((s, si) =>
          s.exercise_prescriptions.map((e) => ({
            session_index: si, template_slot: e.template_slot, exercise_name: e.exercise_name,
            prescribed_sets: e.prescribed_sets, prescribed_reps: e.prescribed_reps, prescribed_weight: e.prescribed_weight,
          }))
        ),
        cardio: prevWeek.cardio.map((c) => ({ day_number: c.day_number, mode: c.mode, duration: c.duration })),
        mobility: prevWeek.mobility.map((m) => ({ set_label: m.set_label, exercise_name: m.exercise_name, sets: m.sets, reps: m.reps })),
      }
    : null;

  return (
    <>
      <Link href={`/coach/clients/${client.id}?tab=program`} className="text-sm font-medium text-navy">
        ← {client.name}
      </Link>
      <WeekEditor
        clientId={client.id}
        clientName={client.name}
        status={week.status}
        templateName={(template as { name: string } | null)?.name ?? null}
        templateWeek={week.template_week}
        initial={editable}
        prev={prev}
        prevWeekNumber={prevWeek?.week_number ?? null}
        library={library ?? []}
        draftNotes={(notes ?? []) as { id: string; body: string }[]}
        loggedExerciseIds={Array.from(new Set((loggedRes.data ?? []).map((r) => r.exercise_prescription_id)))}
        aiReview={aiReview as AiDraft<WeekReview> | null}
      />
    </>
  );
}
