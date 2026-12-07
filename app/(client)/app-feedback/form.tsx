"use client";

import { useEffect, useRef, useState } from "react";
import { clearDraft, readDraft, writeDraft } from "@/lib/draft-store";
import { useRouter } from "next/navigation";
import { submitAppFeedback } from "@/app/actions/app-feedback";
import { Card } from "@/components/ui";
import AutoTextarea from "@/components/auto-textarea";

const VS: [string, string][] = [
  ["much_worse", "Much worse"], ["worse", "Worse"], ["same", "About the same"], ["better", "Better"], ["much_better", "Much better"], ["never_used", "I didn't use the Sheets"],
];
const area = "mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy";

export default function AppFeedbackForm() {
  const router = useRouter();
  const [ease, setEase] = useState<number | null>(null);
  const [vs, setVs] = useState<string | null>(null);
  const [liked, setLiked] = useState("");
  const [problems, setProblems] = useState("");
  const [wishes, setWishes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // Half-typed answers survive leaving the screen
  const restored = useRef(false);
  useEffect(() => {
    const d = readDraft<{ ease: number | null; vs: string | null; liked: string; problems: string; wishes: string }>("app-feedback");
    if (d) {
      setEase(d.ease);
      setVs(d.vs);
      setLiked(d.liked);
      setProblems(d.problems);
      setWishes(d.wishes);
    }
    restored.current = true;
  }, []);
  useEffect(() => {
    if (!restored.current || sent) return;
    const any = ease != null || vs != null || liked.trim() || problems.trim() || wishes.trim();
    writeDraft("app-feedback", any ? { ease, vs, liked, problems, wishes } : null);
  }, [ease, vs, liked, problems, wishes, sent]);

  if (sent)
    return (
      <Card className="bg-done-tint text-center">
        <p className="font-semibold text-ink">Thank you ✓</p>
        <p className="mt-1 text-sm text-ink/80">Chirag has your feedback.</p>
        <button onClick={() => router.push("/today")} className="mt-3 rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white">Back to Today</button>
      </Card>
    );

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="font-semibold text-ink">1. How easy is the app to use?</p>
        <div className="mt-2 grid grid-cols-5 gap-2" role="radiogroup" aria-label="Ease of use">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={ease === n} onClick={() => setEase(n)}
              className={`rounded-xl py-2.5 text-base font-semibold ${ease === n ? "bg-navy text-white" : "bg-paper text-ink ring-1 ring-line"}`}>{n}</button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted"><span>Hard</span><span>Very easy</span></div>
      </Card>
      <Card>
        <p className="font-semibold text-ink">2. Compared with the Google Sheets, the app is…</p>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Compared with the Sheets">
          {VS.map(([k, label]) => (
            <button key={k} role="radio" aria-checked={vs === k} onClick={() => setVs(k)}
              className={`rounded-full px-3 py-1.5 text-sm ${vs === k ? "bg-navy text-white" : "bg-paper text-ink ring-1 ring-line"}`}>{label}</button>
          ))}
        </div>
      </Card>
      <Card>
        <label className="font-semibold text-ink">3. What do you like?
          <AutoTextarea rows={3} className={area} value={liked} onChange={(e) => setLiked(e.target.value)} />
        </label>
      </Card>
      <Card>
        <label className="font-semibold text-ink">4. What&apos;s confusing, slow or not working?
          <AutoTextarea rows={3} className={area} value={problems} onChange={(e) => setProblems(e.target.value)} placeholder="Screenshots are welcome in Chat" />
        </label>
      </Card>
      <Card>
        <label className="font-semibold text-ink">5. Anything you&apos;d add or change?
          <AutoTextarea rows={3} className={area} value={wishes} onChange={(e) => setWishes(e.target.value)} />
        </label>
      </Card>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true); setError(null);
          try { await submitAppFeedback({ ease, vs_sheets: vs, liked, problems, wishes }); clearDraft("app-feedback");
      setSent(true); }
          catch (e) { setError(e instanceof Error ? e.message : String(e)); }
          finally { setBusy(false); }
        }}
        className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Sending…" : "Send feedback"}
      </button>
    </div>
  );
}
