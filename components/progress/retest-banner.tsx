import Link from "next/link";

export default function RetestBanner({ due, today, className = "mb-4" }: { due: { last: string; due: string } | null; today: string; className?: string }) {
  if (!due) return null;
  const days = Math.round((Date.parse(due.due) - Date.parse(today)) / 86400000);
  if (days > 14) return null;
  return (
    <Link href="/progress/retest" className={`${className} block rounded-2xl border-l-4 border-amber bg-amber-tint px-4 py-3`}>
      <p className="text-sm font-semibold text-ink">{days <= 0 ? "Time to redo your fitness tests" : `Fitness tests due in ${days} day${days === 1 ? "" : "s"}`}</p>
      <p className="text-sm text-ink">Every 3 months we repeat them to see how far you&apos;ve come. Tap to see how to do each test and enter your results.</p>
      <p className="mt-1 text-sm font-medium text-navy">Redo my tests →</p>
    </Link>
  );
}
