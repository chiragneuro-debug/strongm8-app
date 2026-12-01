import { Card, SectionTitle } from "@/components/ui";
import { CAPACITY, type Capacity } from "@/lib/capacity";

/** Is 40 still the right number? Advice only. */
export default function CapacityCard({ c }: { c: Capacity }) {
  const tone = c.verdict === "hold" ? "border-amber/60" : "";
  return (
    <Card className={tone}>
      <SectionTitle aside={<span className="text-xs text-muted">{c.active} active · {c.joining} joining · {c.free} free of {CAPACITY}</span>}>Capacity</SectionTitle>
      <p className={`text-sm font-semibold ${c.verdict === "hold" ? "text-[#9A5419]" : "text-ink"}`}>{c.headline}</p>
      <ul className="mt-2 flex flex-col gap-1 text-sm">
        {c.signals.map((s) => (
          <li key={s.text} className={s.bad ? "text-[#9A5419]" : "text-muted"}>
            {s.bad ? "▲ " : "· "}
            {s.text}
          </li>
        ))}
      </ul>
    </Card>
  );
}
