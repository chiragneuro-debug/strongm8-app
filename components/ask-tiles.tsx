"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { answerAsk } from "@/app/actions/client-asks";
import { registerUpload } from "@/app/actions/chat";
import { shrinkPhoto, uploadFile } from "@/lib/upload";
import { isVideo } from "@/lib/upload";

export type Ask = { id: string; kind: "reply" | "upload"; text: string };

/** Today: questions Chirag has asked this client. Type a reply, or upload a file; either goes to him in chat. */
export default function AskTiles({ clientId, asks }: { clientId: string; asks: Ask[] }) {
  if (!asks.length) return null;
  return (
    <>
      {asks.map((a) => (
        <AskTile key={a.id} clientId={clientId} ask={a} />
      ))}
    </>
  );
}

function AskTile({ clientId, ask }: { clientId: string; ask: Ask }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const finish = () => {
    setSent(true);
    startTransition(() => router.refresh());
  };

  async function sendReply() {
    setBusy(true);
    setError(null);
    try {
      await answerAsk({ id: ask.id, body: text });
      finish();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendFile(file: File) {
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const f = isVideo(file) ? file : await shrinkPhoto(file);
      const { path, contentType } = await uploadFile(clientId, f, setProgress);
      const { media } = await registerUpload({ path, kind: "chat_attachment", mime: contentType, size: f.size, caption: file.name });
      await answerAsk({ id: ask.id, body: text, mediaId: media.id, fileName: file.name });
      finish();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (sent)
    return (
      <div className="rounded-2xl border border-line bg-white p-4">
        <p className="text-sm font-medium text-ink">Sent to Chirag. Thank you.</p>
      </div>
    );

  return (
    <div className="rounded-2xl border border-navy/30 bg-navy-tint p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-navy">From Chirag</p>
      <p className="mt-1 font-semibold text-ink">{ask.text}</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={ask.kind === "reply" ? 3 : 2}
        placeholder={ask.kind === "reply" ? "Type your answer" : "Add a note (optional)"}
        className="mt-3 w-full rounded-xl border border-line bg-white px-3 py-2 text-base text-ink"
      />
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <div className="mt-3 flex items-center gap-3">
        {ask.kind === "reply" ? (
          <button onClick={sendReply} disabled={busy || !text.trim()} className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
            {busy ? "Sending…" : "Send to Chirag"}
          </button>
        ) : (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf,.pdf,.doc,.docx"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && sendFile(e.target.files[0])}
            />
            <button onClick={() => fileRef.current?.click()} disabled={busy} className="rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
              {busy ? `Uploading ${Math.round(progress * 100)}%` : "Upload a file or photo"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
