import Link from "next/link";

/** On Today or the onboarding page: Chirag asked for some tests again. */
export default function RedoTile({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <Link href="/start/redo" className="block rounded-2xl border-l-4 border-amber bg-amber-tint px-4 py-3">
      <p className="text-sm font-semibold text-ink">Chirag asked you to redo {names.length === 1 ? "a test" : `${names.length} tests`}</p>
      <p className="mt-0.5 text-sm text-ink/85">{names.join(", ")}</p>
      <p className="mt-1 text-sm font-medium text-navy">See why and send them →</p>
    </Link>
  );
}
