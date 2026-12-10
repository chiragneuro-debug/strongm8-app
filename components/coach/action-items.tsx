"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markActionItemsDone } from "@/app/actions/action-items";
import { askClient, cancelAsk } from "@/app/actions/client-asks";

// Today: Chirag's action items from call notes and chats (one list each). Tick any, then "Done" or
// "Ask AI to do them" (one Ask AI chat per client).

export type ActionItem = { id: string; clientId: string; name: string; text: string; why: string | null; callDay: string | null; source: "call" | "chat"; status: "open" | "with_ai"; chatId: string | null; askKind: "reply" | "upload" | null; askText: string | null; answered: string | null };

type AiResult = { clientId: string; name: string; chatId: string | null; answer: string | null; error: string | null };

export default function ActionItems({ items }: { items: ActionItem[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"done" | "ai" | null>(null);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<AiResult[] | null>(null);
  // Turn an item into a tile on the client's home page: which row is being drafted
  const [asking, setAsking] = useState<{ id: string; kind: "reply" | "upload"; text: string } | null>(null);
  const [askBusy, setAskBusy] = useState(false);

  async function sendAsk() {
    if (!asking) return;
    setAskBusy(true);
    setError(null);
    try {
      await askClient(asking.id, asking.kind, asking.text);
      setAsking(null);
      startTransition(() => router.refresh());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAskBusy(false);
    }
  }

  async function withdraw(id: string) {
    setError(null);
    try {
      await cancelAsk(id);
      startTransition(() => router.refresh());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const all = picked.size === items.length && items.length > 0;
  const ids = Array.from(picked);

  async function done() {
    setBusy("done");
    setError(null);
    try {
      await markActionItemsDone(ids);
      setPicked(new Set());
      startTransition(() => router.refresh());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function askAi() {
    setBusy("ai");
    setError(null);
    setResults(null);
    try {
      const res = await fetch("/api/coach/action-items/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) });
      const json = (await res.json()) as { results?: AiResult[]; error?: string };
      if (!res.ok || !json.results) throw new Error(json.error ?? "Ask AI didn't answer. Try again.");
      setResults(json.results);
      setPicked(new Set());
      startTransition(() => router.refresh());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-3 px-4 py-3">
            <input
              type="checkbox"
              checked={picked.has(i.id)}
              onChange={() => toggle(i.id)}
              aria-label={`Select: ${i.text}`}
              className="mt-1 h-5 w-5 shrink-0 accent-navy"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink" onClick={() => toggle(i.id)}>
                {i.text}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                <Link href={i.source === "chat" ? `/coach/clients/${i.clientId}` : `/coach/clients/${i.clientId}?tab=profile&view=notes`} className="font-medium text-navy">
                  {i.name}
                </Link>
                {i.callDay ? ` · ${i.source === "chat" ? "chat" : "call"} ${i.callDay}` : ""}
                {i.why ? ` · ${i.why}` : ""}
                {i.status === "with_ai" && i.chatId && (
                  <>
                    {" · "}
                    <Link href={`/coach/ai?chat=${i.chatId}`} className="font-medium text-navy">
                      With Ask AI: see what it did
                    </Link>
                  </>
                )}
              </p>
              {i.answered ? (
                <p className="mt-1 text-xs font-medium text-green-700">Client answered: <span className="font-normal text-ink">{i.answered}</span> (in chat). Tick it done when handled.</p>
              ) : i.askKind ? (
                <p className="mt-1 text-xs text-muted">
                  Asked {i.askKind === "upload" ? "for an upload" : "for a reply"}: &ldquo;{i.askText}&rdquo; ·{" "}
                  <button type="button" onClick={() => withdraw(i.id)} className="font-medium text-navy">Withdraw</button>
                </p>
              ) : asking?.id === i.id ? (
                <div className="mt-2 rounded-lg border border-line p-2">
                  <textarea
                    value={asking.text}
                    onChange={(e) => setAsking({ ...asking, text: e.target.value })}
                    rows={2}
                    className="w-full rounded-md border border-line px-2 py-1.5 text-sm text-ink"
                    aria-label="What the client will see"
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <select value={asking.kind} onChange={(e) => setAsking({ ...asking, kind: e.target.value as "reply" | "upload" })} className="rounded-md border border-line px-2 py-1">
                      <option value="reply">They type a reply</option>
                      <option value="upload">They upload a file</option>
                    </select>
                    <button type="button" disabled={askBusy || !asking.text.trim()} onClick={sendAsk} className="rounded-md bg-navy px-3 py-1 font-medium text-white disabled:opacity-40">
                      {askBusy ? "Sending…" : "Show on their home page"}
                    </button>
                    <button type="button" onClick={() => setAsking(null)} className="text-muted">Cancel</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setAsking({ id: i.id, kind: "reply", text: "" })} className="mt-1 text-xs font-medium text-navy">
                  Ask the client
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
        <button type="button" onClick={() => setPicked(all ? new Set() : new Set(items.map((i) => i.id)))} className="mr-auto text-sm font-medium text-navy">
          {all ? "Clear" : "Select all"}
        </button>
        <button
          type="button"
          disabled={!picked.size || !!busy}
          onClick={done}
          className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink disabled:opacity-40"
        >
          {busy === "done" ? "Saving…" : `Done${picked.size ? ` (${picked.size})` : ""}`}
        </button>
        <button
          type="button"
          disabled={!picked.size || !!busy}
          onClick={askAi}
          className="rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
        >
          {busy === "ai" ? "Ask AI is working… (up to a minute or two)" : "Ask AI to do them"}
        </button>
      </div>
      {error && <p className="px-4 pb-3 text-sm text-red-700">{error}</p>}
      {results && (
        <ul className="flex flex-col gap-2 border-t border-line px-4 py-3 text-sm">
          {results.map((r) => (
            <li key={r.clientId}>
              <p className="font-semibold text-ink">{r.name}</p>
              {r.error ? (
                <p className="text-red-700">{r.error}</p>
              ) : (
                <>
                  <p className="line-clamp-4 whitespace-pre-line text-muted">{r.answer}</p>
                  {r.chatId && (
                    <Link href={`/coach/ai?chat=${r.chatId}`} className="text-sm font-medium text-navy">
                      Open the chat ›
                    </Link>
                  )}
                </>
              )}
            </li>
          ))}
          <li className="text-xs text-muted">Ask AI only changes drafts and records; check its changes, then tick the items done.</li>
        </ul>
      )}
    </div>
  );
}
