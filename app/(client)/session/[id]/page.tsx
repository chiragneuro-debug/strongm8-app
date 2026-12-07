import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Session } from "@/lib/program";
import type { LoggedSet, LoggedWarmup } from "@/lib/logging";
import SessionLogger from "./session-logger";
import { libraryVideos, videoKey, withVideo } from "@/lib/video";
import { formStatuses } from "@/lib/form-checks";
import type { SentVideo } from "@/components/video-status";

export default async function SessionPage({ params }: { params: { id: string } }) {
  const { client } = await requireClient();
  const supabase = createClient();

  // RLS only returns sessions from this client's LIVE weeks.
  const { data } = await supabase
    .from("sessions")
    .select(
      "id, label, order_index, warmup, cooldown, week_id, weeks ( week_number ), exercise_prescriptions ( id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, record_video, video_reason, progressed_fields, order_index, added_by_client, set_plan, warmup_sets, superset, rep_test )"
    )
    .eq("id", params.id)
    .maybeSingle();
  if (!data) notFound();

  const session = data as unknown as Session & { week_id: string; weeks: { week_number: number } | null };
  const sorted = [...session.exercise_prescriptions].sort((a, b) => a.order_index - b.order_index);
  const ids = sorted.map((e) => e.id);
  const names = Array.from(new Set(sorted.map((e) => e.exercise_name)));

  const cols = "exercise_prescription_id, set_number, reps_logged, weight_logged, weight_unit, duration_seconds, rir_logged, notes, session_date";
  const [{ data: logged }, { data: history }, { data: library }, { data: completion }, { data: warmups }, { data: media }] = await Promise.all([
    supabase.from("logged_sets").select(cols).in("exercise_prescription_id", ids),
    supabase
      .from("logged_sets")
      .select(`${cols}, exercise_prescriptions!inner ( exercise_name )`)
      .in("exercise_prescriptions.exercise_name", names)
      .not("exercise_prescription_id", "in", `(${ids.join(",")})`)
      .order("session_date", { ascending: false })
      .limit(400),
    supabase.from("exercise_library").select("id, name, pattern, video_url").order("name"),
    supabase.from("session_completions").select("session_id").eq("client_id", client.id).eq("session_id", session.id).maybeSingle(),
    supabase.from("logged_warmups").select("exercise_prescription_id, set_number, reps_logged, duration_seconds, weight_logged, weight_unit").in("exercise_prescription_id", ids),
    // Form videos already sent for these exercises, shown set by set
    supabase.from("media_uploads").select("exercise_prescription_id, set_number, reviewed_at, created_at").eq("kind", "form_video").in("exercise_prescription_id", ids).order("created_at"),
  ]);
  const sentVideos: Record<string, SentVideo[]> = {};
  for (const m of (media ?? []) as { exercise_prescription_id: string; set_number: number | null; reviewed_at: string | null; created_at: string }[])
    (sentVideos[m.exercise_prescription_id] ??= []).push({ set: m.set_number, reviewed: !!m.reviewed_at, at: m.created_at });

  // An exercise with no link of its own gets the library's video
  const videos = libraryVideos((library ?? []) as { name: string; video_url: string | null }[]);
  const forms = await formStatuses(supabase, client.id);
  const exercises = sorted.map((e) => ({ ...withVideo(e, videos), form: forms[videoKey(e.exercise_name)] }));

  // Most recent previous session's sets, per exercise name
  const lastTime: Record<string, LoggedSet[]> = {};
  const lastDate: Record<string, string> = {};
  for (const row of (history ?? []) as unknown as (LoggedSet & { exercise_prescriptions: { exercise_name: string } })[]) {
    const name = row.exercise_prescriptions.exercise_name;
    if (!lastDate[name]) lastDate[name] = row.session_date;
    if (row.session_date === lastDate[name]) (lastTime[name] ??= []).push(row);
  }
  Object.values(lastTime).forEach((sets) => sets.sort((a, b) => a.set_number - b.set_number));

  return (
    <>
      <Link href="/plan" className="text-sm font-medium text-navy">
        ← Week {session.weeks?.week_number ?? ""}
      </Link>
      <SessionLogger
        clientId={client.id}
        clientTimezone={client.timezone}
        defaultUnit={client.weight_unit}
        session={{ id: session.id, label: session.label, warmup: session.warmup, cooldown: session.cooldown }}
        exercises={exercises}
        library={(library ?? []) as { id: string; name: string; pattern: string | null; video_url: string | null }[]}
        logged={(logged ?? []) as LoggedSet[]}
        warmups={(warmups ?? []) as LoggedWarmup[]}
        lastTime={lastTime}
        lastDate={lastDate}
        markedComplete={!!completion}
        sentVideos={sentVideos}
      />
    </>
  );
}
