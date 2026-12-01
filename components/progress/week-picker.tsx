import Link from "next/link";

// Chips for the most recent weeks, newest first.
export default function WeekPicker({ weeks, selected, href }: { weeks: number[]; selected: number; href: (n: number) => string }) {
  const recent = [...weeks].sort((a, b) => b - a).slice(0, 12);
  return (
    <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1 no-scrollbar">
      {recent.map((n) => (
        <Link
          key={n}
          href={href(n)}
          aria-current={n === selected ? "page" : undefined}
          className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${n === selected ? "bg-navy text-white" : "border border-line bg-white text-ink"}`}
        >
          Week {n}
        </Link>
      ))}
    </div>
  );
}
