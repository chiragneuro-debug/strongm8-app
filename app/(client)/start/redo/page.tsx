import Link from "next/link";
import { requireClient } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIn } from "@/lib/program";
import { isOnboarding } from "@/lib/status";
import { openRedos } from "@/lib/test-redos";
import { TESTS } from "@/lib/tests-catalog";
import { Card, PageHeader } from "@/components/ui";
import RedoForm, { type RedoTest } from "./redo-form";

export const dynamic = "force-dynamic";
const norm = (x: string) => x.trim().toLowerCase();

/** The tests Chirag asked this client to redo, with his reason and the how-to. */
export default async function RedoPage() {
  const { client } = await requireClient();
  const sb = createClient();
  const asks = await openRedos(sb, client.id);
  const ids = asks.map((a) => a.result_id).filter(Boolean) as string[];
  const { data: old } = ids.length ? await sb.from("assessment_results").select("id, value, unit").in("id", ids) : { data: [] };
  const prev = new Map(((old ?? []) as { id: string; value: string | null; unit: string | null }[]).map((r) => [r.id, r]));
  const tests: RedoTest[] = asks.map((a) => {
    const t = TESTS.find((x) => norm(x.name) === norm(a.test_name));
    const p = a.result_id ? prev.get(a.result_id) : undefined;
    return {
      id: a.id, name: a.test_name, reason: a.reason, unit: t?.unit ?? p?.unit ?? null, placeholder: t?.placeholder ?? null, last: p?.value ?? null,
      how: t?.how ?? "Ask Chirag in Chat how to do this one.", equipment: t?.equipment ?? null, camera: !!t?.camera, videoOnly: !!t?.videoOnly,
    };
  });
  const back = isOnboarding(client.status) ? { href: "/start", label: "Getting started" } : { href: "/today", label: "Today" };
  return (
    <>
      <Link href={back.href} className="text-sm font-medium text-navy">
        ← {back.label}
      </Link>
      <PageHeader eyebrow="Assessment" title="Redo some tests" />
      {tests.length ? <RedoForm clientId={client.id} tests={tests} today={todayIn(client.timezone)} back={back.href} /> : <Card className="text-sm text-muted">Nothing to redo right now.</Card>}
    </>
  );
}
