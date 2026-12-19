"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitParq, type ParqAnswers } from "@/app/actions/assessments";
import { unwrap } from "@/lib/action-result";
import { FOLLOW, MAIN } from "@/lib/parq-questions";

export function YesNo({ value, onChange }: { value: boolean | undefined; onChange: (v: boolean) => void }) {
  return (
    <div className="mt-2 flex gap-2" role="radiogroup">
      {[["Yes", true], ["No", false]].map(([l, v]) => (
        <button type="button" key={l as string} role="radio" aria-checked={value === v} onClick={() => onChange(v as boolean)}
          className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${value === v ? (v ? "bg-amber text-white" : "bg-navy text-white") : "bg-paper text-ink ring-1 ring-line"}`}>
          {l as string}
        </button>
      ))}
    </div>
  );
}

/** The questions themselves, shared by the About you form and this page. */
export function ParqFields({
  main, setMain, fu, setFu,
}: {
  main: ParqAnswers["main"];
  setMain: (m: ParqAnswers["main"]) => void;
  fu: Record<string, boolean>;
  setFu: (f: Record<string, boolean>) => void;
}) {
  const anyYes = Object.values(main).some((x) => x.yes);
  return (
    <>
      {MAIN.map((m, i) => (
        <div key={m.key} className="rounded-2xl border border-line bg-white p-4">
          <p className="text-[15px] text-ink">{i + 1}. {m.q}</p>
          <YesNo value={main[m.key]?.yes} onChange={(yes) => setMain({ ...main, [m.key]: { yes, note: main[m.key]?.note ?? "" } })} />
          {m.note && main[m.key]?.yes && (
            <input className="mt-2 w-full rounded-xl border border-line px-3 py-2 text-base outline-none focus:border-navy" placeholder="Please say what" value={main[m.key]?.note ?? ""}
              onChange={(e) => setMain({ ...main, [m.key]: { yes: true, note: e.target.value } })} />
          )}
        </div>
      ))}
      {anyYes && (
        <div className="flex flex-col gap-3">
          <p className="mt-2 font-semibold text-ink">A few follow-up questions</p>
          {FOLLOW.map((f, i) => (
            <div key={f.key} className="rounded-2xl border border-line bg-white p-4">
              <p className="text-[15px] text-ink">{i + 1}. {f.q}</p>
              <YesNo value={fu[f.key]} onChange={(v) => setFu({ ...fu, [f.key]: v })} />
              {fu[f.key] &&
                f.subs.map((sub, j) => (
                  <div key={sub.key} className="mt-3 border-l-2 border-line pl-3">
                    <p className="text-sm text-ink/85">{i + 1}{String.fromCharCode(97 + j)}. {sub.q}</p>
                    <YesNo value={fu[sub.key]} onChange={(v) => setFu({ ...fu, [sub.key]: v })} />
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function ParqForm({ initial }: { initial: ParqAnswers | null }) {
  const router = useRouter();
  const [main, setMain] = useState<ParqAnswers["main"]>(initial?.main ?? {});
  const [fu, setFu] = useState<Record<string, boolean>>(initial?.followups ?? {});
  const [decl, setDecl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allAnswered = MAIN.every((m) => main[m.key] !== undefined);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink/85">Please read each question carefully and answer honestly. A &ldquo;yes&rdquo; doesn&apos;t stop you training: it means I&apos;ll check a few things with you first.</p>
      <ParqFields main={main} setMain={setMain} fu={fu} setFu={setFu} />

      <label className="mt-2 flex items-start gap-2 rounded-2xl bg-paper p-4 text-sm text-ink">
        <input type="checkbox" className="mt-0.5" checked={decl} onChange={(e) => setDecl(e.target.checked)} />
        I&apos;ve answered every question honestly, and I&apos;ll tell Chirag if my health changes.
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button
        disabled={busy || !allAnswered || !decl}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await unwrap(submitParq({ main, followups: fu, declaration: decl }));
            router.push("/start");
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="rounded-xl bg-navy py-3 text-base font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Sending…" : "Submit"}
      </button>
    </div>
  );
}
