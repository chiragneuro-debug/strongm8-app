import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SignOutButton from "./sign-out-button";

type ExercisePrescription = {
  id: string;
  pattern: string | null;
  exercise_name: string;
  prescribed_sets: number | null;
  prescribed_reps: string | null;
  prescribed_weight: string | null;
  prescribed_rest: string | null;
  video_link: string | null;
  instructions: string | null;
  coach_suggestion: string | null;
  order_index: number;
};

type SessionRow = {
  id: string;
  label: string;
  order_index: number;
  exercise_prescriptions: ExercisePrescription[];
};

export default async function WeekPage() {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: client } = await supabase
    .from("clients")
    .select("id, name")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!client) {
    return (
      <EmptyState
        title="We don't have your profile set up yet"
        body="Ask Chirag to link this email to your client record, then refresh this page."
      />
    );
  }

  const { data: program } = await supabase
    .from("programs")
    .select("id, current_phase")
    .eq("client_id", client.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!program) {
    return (
      <EmptyState
        title={`Hey ${client.name.split(" ")[0]}`}
        body="Your program isn't set up yet — check back once Chirag has it ready."
      />
    );
  }

  const { data: week } = await supabase
    .from("weeks")
    .select("id, week_number, phase_label, warmup_notes")
    .eq("program_id", program.id)
    .eq("status", "live")
    .order("week_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!week) {
    return (
      <EmptyState
        title={`Hey ${client.name.split(" ")[0]}`}
        body="This week's plan isn't live yet — check back shortly."
      />
    );
  }

  const { data: sessions } = await supabase
    .from("sessions")
    .select(
      "id, label, order_index, exercise_prescriptions ( id, pattern, exercise_name, prescribed_sets, prescribed_reps, prescribed_weight, prescribed_rest, video_link, instructions, coach_suggestion, order_index )"
    )
    .eq("week_id", week.id)
    .order("order_index", { ascending: true })
    .order("order_index", {
      ascending: true,
      foreignTable: "exercise_prescriptions",
    });

  const sessionRows = (sessions ?? []) as unknown as SessionRow[];

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 pb-16 pt-8">
      <header className="mb-6 flex items-start justify-between">
        <div>
          <p className="text-sm text-ink/50">Hey {client.name.split(" ")[0]}</p>
          <h1 className="text-xl font-semibold text-ink">
            Week {week.week_number}
            {week.phase_label ? ` · ${week.phase_label}` : ""}
          </h1>
        </div>
        <SignOutButton />
      </header>

      {week.warmup_notes && (
        <p className="mb-6 rounded-lg bg-black/5 p-3 text-sm text-ink/80">
          {week.warmup_notes}
        </p>
      )}

      {sessionRows.length === 0 && (
        <EmptyState
          title="No sessions yet"
          body="This week's sessions haven't been added yet — check back shortly."
          bare
        />
      )}

      <div className="flex flex-col gap-4">
        {sessionRows.map((session) => (
          <section
            key={session.id}
            className="rounded-xl border border-black/10 bg-white p-4"
          >
            <h2 className="mb-3 text-base font-semibold text-ink">
              {session.label}
            </h2>
            <ol className="flex flex-col gap-4">
              {session.exercise_prescriptions
                .slice()
                .sort((a, b) => a.order_index - b.order_index)
                .map((ex) => (
                  <li key={ex.id} className="border-t border-black/5 pt-3 first:border-0 first:pt-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-medium text-ink">
                        {ex.exercise_name}
                      </p>
                      {ex.pattern && (
                        <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
                          {ex.pattern}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-ink/70">
                      {[ex.prescribed_sets ? `${ex.prescribed_sets} sets` : null, ex.prescribed_reps, ex.prescribed_weight, ex.prescribed_rest ? `${ex.prescribed_rest} rest` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {ex.coach_suggestion && (
                      <p className="mt-1 text-sm italic text-ink/60">
                        {ex.coach_suggestion}
                      </p>
                    )}
                    {ex.instructions && (
                      <p className="mt-1 text-sm text-ink/60">{ex.instructions}</p>
                    )}
                    {ex.video_link && (
                      <Link
                        href={ex.video_link}
                        target="_blank"
                        className="mt-1 inline-block text-sm text-accent underline underline-offset-2"
                      >
                        Watch form video
                      </Link>
                    )}
                  </li>
                ))}
            </ol>
          </section>
        ))}
      </div>
    </main>
  );
}

function EmptyState({
  title,
  body,
  bare = false,
}: {
  title: string;
  body: string;
  bare?: boolean;
}) {
  const content = (
    <div className="rounded-xl border border-black/10 bg-white p-6 text-center">
      <p className="text-base font-medium text-ink">{title}</p>
      <p className="mt-2 text-sm text-ink/60">{body}</p>
    </div>
  );

  if (bare) return content;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4">
      {content}
      <div className="mt-6">
        <SignOutButton />
      </div>
    </main>
  );
}
