"use client";

import { useRouter } from "next/navigation";

// Message someone you haven't chatted with yet
export default function NewChat({ clients }: { clients: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <label className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-sm">
      <span className="font-medium text-ink">Message someone else</span>
      <select
        className="min-w-0 rounded-lg border border-line px-2 py-1.5 text-sm text-navy"
        defaultValue=""
        onChange={(e) => e.target.value && router.push(`/coach/inbox/${e.target.value}`)}
      >
        <option value="" disabled>Choose a client</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
    </label>
  );
}
