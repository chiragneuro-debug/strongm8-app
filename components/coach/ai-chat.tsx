"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DisplayEntry } from "@/lib/ai/coach-chat";
import AutoTextarea from "@/components/auto-textarea";
import { readDraft, writeDraft } from "@/lib/draft-store";

const EXAMPLES = [
  "Who hasn't logged anything this week?",
  "Which drafts need me today, and what's changed in them?",
  "How is Atharva's squat progressing?",
  "Add a knee pain question to Vishal's draft check-in",
];

/** The "Ask AI" conversation: Chirag's questions and the AI's answers, with the changes it made. */
export default function AiChat({
  chatId,
  clientId,
  clientName,
  initial,
  weekId = null,
  seed = null,
  onSeedUsed,
  beforeSend,
  onChanged,
}: {
  chatId: string | null;
  clientId: string | null;
  clientName: string | null;
  initial: DisplayEntry[];
  /** Set when the chat sits on a draft week's AI review (it remembers that week) */
  weekId?: string | null;
  /** Text to put in the box (e.g. a "Check these" item); n changes each time; send: send it straight away */
  seed?: { text: string; n: number; send?: boolean } | null;
  /** Called once the seed is used, so a remount doesn't use it again */
  onSeedUsed?: () => void;
  /** Runs before each message (the week editor saves first) */
  beforeSend?: () => Promise<void>;
  /** After the AI changed something */
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<DisplayEntry[]>(initial);
  const [id, setId] = useState(chatId);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Half-typed question survives leaving the page
  const draftKey = `ai-chat:${chatId ?? weekId ?? "new"}`;
  useEffect(() => {
    const d = readDraft<string>(draftKey);
    if (d) setText((t) => t || d);
  }, [draftKey]);
  useEffect(() => writeDraft(draftKey, text.trim() ? text : null), [draftKey, text]);

  useEffect(() => {
    if (!weekId && (entries.length || busy)) end.current?.scrollIntoView({ block: "end" });
  }, [entries.length, busy, weekId]);

  async function send(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setBusy(true);
    setError(null);
    setText("");
    setEntries((e) => [...e, { role: "user", text: question, at: new Date().toISOString() }]);
    try {
      if (beforeSend) await beforeSend();
      const res = await fetch("/api/coach-ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId: id, clientId, weekId, text: question }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
      setEntries((e) => [...e, { role: "assistant", text: json.answer || "(No answer.)", actions: json.actions?.length ? json.actions : undefined, at: new Date().toISOString() }]);
      if (!id) {
        setId(json.chatId);
        if (!weekId) router.replace(`/coach/ai?chat=${json.chatId}`, { scroll: false });
      }
      if (json.actions?.length) onChanged?.();
      else if (!weekId) router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setText(question);
      setEntries((e) => e.slice(0, -1));
    } finally {
      setBusy(false);
    }
  }

  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (!seed) return;
    onSeedUsed?.();
    if (seed.send) {
      sendRef.current(seed.text);
      end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
      return;
    }
    setText(seed.text);
    box.current?.focus();
    box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  return (
    <div className="flex flex-col gap-3">
      {entries.length === 0 && !weekId && (
        <div className="rounded-2xl border border-line bg-white p-4 text-sm">
          <p className="font-semibold text-ink">{clientName ? `Ask about ${clientName}, or anyone else` : "Ask about any client"}</p>
          <p className="mt-1 text-muted">It looks up plans, logs, check-ins, chat and call notes. It can change drafts when you ask; you still approve every week.</p>
          <div className="mt-3 flex flex-col gap-1.5">
            {(clientName ? [`How did ${clientName.split(" ")[0]}'s last week go?`, `What should I change in ${clientName.split(" ")[0]}'s next draft?`, ...EXAMPLES.slice(0, 2)] : EXAMPLES).map((x) => (
              <button key={x} onClick={() => send(x)} className="rounded-xl bg-paper px-3 py-2 text-left text-ink">
                {x}
              </button>
            ))}
          </div>
        </div>
      )}

      {entries.map((e, i) => (
        <div key={i} className={e.role === "user" ? "ml-8 self-end rounded-2xl rounded-br-md bg-navy px-4 py-2.5 text-sm text-white" : "mr-4 rounded-2xl rounded-bl-md border border-line bg-white px-4 py-3 text-sm text-ink"}>
          <p className="whitespace-pre-line">{e.text}</p>
          {e.actions && (
            <ul className="mt-2 flex flex-col gap-1 border-t border-line pt-2">
              {e.actions.map((a, j) => (
                <li key={j} className="text-xs">
                  <span className="font-semibold text-done">✓ </span>
                  {a.href ? <Link href={a.href} className="font-medium text-navy">{a.label} ›</Link> : a.label}
                </li>
              ))}
              <li className="text-[11px] text-muted">Drafts stay hidden from the client until you approve them.</li>
            </ul>
          )}
        </div>
      ))}
      {busy && <p className="mr-4 rounded-2xl border border-line bg-white px-4 py-3 text-sm text-muted">Looking things up… this can take up to a minute.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div ref={end} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className={`${weekId ? "" : "sticky bottom-20 z-10 shadow-sm md:bottom-4"} flex items-end gap-2 rounded-2xl border border-line bg-white p-2`}
      >
        <AutoTextarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 768px)").matches) {
              e.preventDefault();
              send(text);
            }
          }}
          rows={2}
          maxHeight={260}
          placeholder={weekId ? "Ask about an item, or tell it what to change…" : "Ask anything about your clients…"}
          className="min-h-[2.75rem] flex-1 resize-none px-2 py-1.5 text-base outline-none"
        />
        <button disabled={busy || !text.trim()} className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
          Send
        </button>
      </form>
    </div>
  );
}
