"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveBlockTargets } from "@/app/actions/progress";
import { Card, SectionTitle } from "@/components/ui";

type Item = { id?: string; description: string; status: string };
const STATUSES = [["active", "In progress"], ["met", "Met"], ["partly", "Partly"], ["not_met", "Not met"]] as const;

// The coach's 2–3 targets for each 4-week phase. Clients see the latest set
// on their profile, so only write what you've decided. Saving the targets for
// the next phase is what finishes a phase review (lib/phase-clock.ts).
export default function BlockTargetsEditor({
  clientId,
  blocks,
  defaultFromWeek,
  suggestedNewBlock,
  undecided = 0,
}: {
  clientId: string;
  blocks: { fromWeek: number; items: Item[] }[];
  defaultFromWeek: number;
  suggestedNewBlock: number | null;
  /** Live goals and open challenges not reviewed in the last week: a new block waits for them */
  undecided?: number;
}) {
  const router = useRouter();
  const [fromWeek, setFromWeek] = useState(blocks[0]?.fromWeek ?? defaultFromWeek);
  const current = blocks.find((b) => b.fromWeek === fromWeek)?.items ?? [];
  const [items, setItems] = useState<Item[]>(current.length ? current : [{ description: "", status: "active" }]);
  const [status, setStatus] = useState<string | null>(null);
  // Editing a block that exists is always allowed; starting a new one needs the review first
  const locked = undecided > 0 && !blocks.some((b) => b.fromWeek === fromWeek);

  function switchTo(fw: number) {
    setFromWeek(fw);
    const it = blocks.find((b) => b.fromWeek === fw)?.items ?? [];
    setItems(it.length ? it : [{ description: "", status: "active" }]);
    setStatus(null);
  }

  return (
    <Card>
      <SectionTitle>Next 4 weeks (client sees these)</SectionTitle>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        {blocks.map((b) => (
          <button key={b.fromWeek} onClick={() => switchTo(b.fromWeek)} className={`rounded-full px-3 py-1 ${b.fromWeek === fromWeek ? "bg-navy text-white" : "border border-line"}`}>
            From W{b.fromWeek}
          </button>
        ))}
        {(suggestedNewBlock != null || !blocks.length) && !blocks.some((b) => b.fromWeek === (suggestedNewBlock ?? defaultFromWeek)) && (
          <button onClick={() => switchTo(suggestedNewBlock ?? defaultFromWeek)} className="rounded-full border border-dashed border-navy px-3 py-1 text-navy">
            + Next phase from W{suggestedNewBlock ?? defaultFromWeek}
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((it, i) => (
          <li key={i} className="flex flex-col gap-1">
            <input
              value={it.description}
              placeholder="e.g. Average 3 weigh-ins a week"
              onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))}
              className="w-full rounded-lg border border-line px-2 py-1.5 text-base md:text-sm"
            />
            <div className="flex gap-1">
              {STATUSES.map(([k, l]) => (
                <button key={k} onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, status: k } : x)))} className={`rounded-md px-2 py-0.5 text-xs ${it.status === k ? "bg-navy text-white" : "text-muted"}`}>
                  {l}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-3 text-sm">
        {items.length < 4 && (
          <button onClick={() => setItems([...items, { description: "", status: "active" }])} className="font-medium text-navy">
            + Target
          </button>
        )}
        <button
          onClick={async () => {
            setStatus("Saving…");
            try {
              await saveBlockTargets(clientId, fromWeek, items);
              setStatus("Saved");
              router.refresh();
            } catch (e) {
              setStatus((e as Error).message);
            }
          }}
          disabled={locked}
          className="rounded-lg bg-navy px-3 py-1.5 font-medium text-white disabled:opacity-40"
        >
          Save
        </button>
        {status && <span className="text-xs text-muted">{status}</span>}
      </div>
      {locked && <p className="mt-2 text-xs text-[#9A5419]">Decide the {undecided} goal{undecided === 1 ? "" : "s"} and challenge{undecided === 1 ? "" : "s"} in the phase review first. Then the next phase&apos;s targets can be saved.</p>}
    </Card>
  );
}
