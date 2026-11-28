import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, ComingSoon, PageHeader, SectionTitle } from "@/components/ui";
import SignOutButton from "@/components/sign-out-button";

export default async function MePage() {
  const viewer = await requireClient();
  const { client } = viewer;
  const supabase = createClient();
  const { data: restrictions } = await supabase.from("my_restrictions").select("id, client_label, client_explanation");

  const facts = [
    ["Training phase", client.phase],
    ["Nutrition", client.nutrition_phase],
    ["Week", client.current_week?.toString()],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <>
      <PageHeader title={client.name} eyebrow={viewer.email} />
      <div className="flex flex-col gap-4">
        {facts.length > 0 && (
          <Card>
            <dl className="grid grid-cols-3 gap-3">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="mt-0.5 font-semibold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        )}

        {restrictions && restrictions.length > 0 && (
          <Card>
            <SectionTitle>What we&apos;re working around</SectionTitle>
            <ul className="flex flex-col gap-2 text-sm">
              {restrictions.map((r) => (
                <li key={r.id}>
                  <span className="font-semibold text-ink">{r.client_label}</span>
                  {r.client_explanation && <span className="text-muted"> — {r.client_explanation}</span>}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <ComingSoon title="Calls, payments and your profile" phase="Phases 5–7">
          Book your weekly call, see your subscription and renewal date, and view
          your full profile.
        </ComingSoon>

        <div className="pt-2 text-center">
          <SignOutButton />
        </div>
      </div>
    </>
  );
}
