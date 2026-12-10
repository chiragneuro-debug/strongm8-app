"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markActionItemsDone, sendTaskMessage } from "@/app/actions/action-items";

// Today: tasks for moving clients' plan start days (coach_action_items, source 'schedule').
// A task with a drafted message is sent to the client's chat from here (edit it first if
// needed); the others link to the client's plans and are ticked off with Done.

export type ScheduleTask = { id: string; clientId: string; name: string; text: string; why: string | null; due: string | null; overdue: boolean; message: string | null };

export default function ScheduleTasks({ tasks }: { tasks: ScheduleTask[] }) {
  return (
    <ul className="divide-y divide-line">
      {tasks.map((t) => (
        <Task key={t.id} t={t} />
      ))}
    </ul>
  );
}

function Task({ t }: { t: ScheduleTask }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState(t.message ?? "");

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      startTransition(() => router.refresh());
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <li className="px-4 py-3">
      <p className="text-sm text-ink">{t.text}</p>
      <p className="mt-0.5 text-xs text-muted">
        <Link href={t.message ? `/coach/inbox/${t.clientId}` : `/coach/clients/${t.clientId}?tab=program`} className="font-medium text-navy">
          {t.name}
        </Link>
        {t.why ? ` · ${t.why}` : ""}
        {t.due && <span className={t.overdue ? "font-medium text-[#9A5419]" : ""}>{` · by ${t.due}`}</span>}
      </p>

      {t.message !== null ? (
        <details className="group mt-2">
          <summary className="cursor-pointer list-none text-sm font-medium text-navy [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Read and send the message ›</span>
            <span className="hidden group-open:inline">Hide message</span>
          </summary>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={9}
            className="mt-2 w-full rounded-lg border border-line bg-white p-2 text-sm text-ink"
            aria-label={`Message to ${t.name}`}
          />
          <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => run(() => markActionItemsDone([t.id]))} className="mr-auto text-sm font-medium text-muted disabled:opacity-40">
              Sent it another way
            </button>
            <button
              type="button"
              disabled={busy || !body.trim()}
              onClick={() => run(() => sendTaskMessage(t.id, body))}
              className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            >
              {busy ? "Sending…" : "Send in chat"}
            </button>
          </div>
        </details>
      ) : (
        <div className="mt-2 flex items-center justify-end gap-2">
          <Link href={`/coach/clients/${t.clientId}?tab=program`} className="mr-auto text-sm font-medium text-navy">
            Open {t.name.split(" ")[0]}&apos;s plans ›
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => markActionItemsDone([t.id]))}
            className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink disabled:opacity-40"
          >
            {busy ? "Saving…" : "Done"}
          </button>
        </div>
      )}
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
    </li>
  );
}
