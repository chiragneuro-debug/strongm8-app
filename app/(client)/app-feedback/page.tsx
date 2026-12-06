import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui";
import AppFeedbackForm from "./form";

export const dynamic = "force-dynamic";

export default async function AppFeedbackPage() {
  const { client } = await requireClient();
  const { count } = await createClient().from("app_feedback").select("id", { count: "exact", head: true }).eq("client_id", client.id);
  return (
    <>
      <Link href="/me" className="text-sm font-medium text-navy">← Me</Link>
      <PageHeader eyebrow="Feedback" title="How's the app working?" />
      <p className="-mt-2 mb-4 text-sm text-muted">
        The app is new, and your answers decide what gets fixed and improved next. Every question is optional.
        {count ? " Thanks for your earlier feedback: send more any time." : ""}
      </p>
      <AppFeedbackForm />
    </>
  );
}
