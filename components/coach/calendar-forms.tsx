"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cancelCall, disconnectGoogle, importGoogleCalls, saveBookingSettings } from "@/app/actions/booking";
import type { CallType, BookingSettings } from "@/lib/booking";
import Fold from "@/components/fold";

export function DisconnectButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        if (!confirm("Disconnect Google Calendar? Clients won't be able to book until you connect again.")) return;
        await disconnectGoogle();
        router.refresh();
      }}
      className="text-muted underline underline-offset-2"
    >
      Disconnect
    </button>
  );
}

export function ImportCallsButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<{ title: string; when: string; why: string }[]>([]);
  const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
  return (
    <div className="flex flex-col gap-1">
      <button
        disabled={busy}
        className="self-start font-medium text-navy disabled:opacity-50"
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const r = await importGoogleCalls();
            setSkipped(r.skipped);
            setMsg(r.added ? `Added ${r.added} call${r.added === 1 ? "" : "s"} from Google Calendar.` : "Every call on Google Calendar is already in the app.");
            router.refresh();
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Checking the calendar…" : "Pull in calls booked on Google Calendar"}
      </button>
      <p className="text-xs text-muted">Done every hour too. Events titled like &ldquo;Weekly Follow Up (Name)&rdquo; in the next 4 weeks become app bookings: clients see them and get the reminder an hour before.</p>
      {msg && <p className="text-xs text-ink">{msg}</p>}
      {skipped.length > 0 && (
        <ul className="text-xs text-[#9A5419]">
          {skipped.map((s) => (
            <li key={s.title + s.when}>{s.title}, {when(s.when)}: {s.why}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CoachCancelButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        if (!confirm(`Cancel ${label}? The client is notified and the calendar event is removed.`)) return;
        setBusy(true);
        try {
          await cancelCall(id);
          router.refresh();
        } catch (e) {
          alert((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
      className="text-muted underline underline-offset-2 disabled:opacity-50"
    >
      Cancel
    </button>
  );
}

const num = "w-16 rounded-lg border border-line bg-white px-2 py-1.5 text-center text-base md:text-sm";

export function BookingSettingsForm({ types: initialTypes, settings: initialSettings }: { types: CallType[]; settings: BookingSettings }) {
  const router = useRouter();
  const [types, setTypes] = useState(initialTypes);
  const [settings, setSettings] = useState(initialSettings);
  const [status, setStatus] = useState<string | null>(null);
  const setType = (code: string, patch: Partial<CallType>) => setTypes((ts) => ts.map((t) => (t.code === code ? { ...t, ...patch } : t)));

  async function save() {
    setStatus("Saving…");
    try {
      await saveBookingSettings({ settings, types });
      setStatus("Saved");
      router.refresh();
    } catch (e) {
      setStatus((e as Error).message);
    }
  }

  return (
    <Fold title="Booking rules" summary="Call lengths, gaps, notice and who can book">
      <div className="flex flex-col gap-3 text-sm">
        {types.map((t) => (
          <div key={t.code} className="rounded-xl bg-paper p-3">
            <p className="font-semibold text-ink">{t.label}</p>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {(
                [
                  ["duration_minutes", "Length (min)"],
                  ["buffer_minutes", "Gap around (min)"],
                  ["min_notice_hours", "Book ahead (h)"],
                  ["cancel_notice_hours", "Change/cancel ahead (h)"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center justify-between gap-2">
                  <span className="text-muted">{l}</span>
                  <input inputMode="numeric" value={t[k]} onChange={(e) => setType(t.code, { [k]: Number(e.target.value.replace(/\D/g, "")) || 0 })} className={num} />
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="flex items-center justify-between gap-2">
            <span className="text-muted">Bookable event title</span>
            <input value={settings.available_title} onChange={(e) => setSettings({ ...settings, available_title: e.target.value })} className="w-28 rounded-lg border border-line bg-white px-2 py-1.5 text-base md:text-sm" />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-muted">Start times every (min)</span>
            <input inputMode="numeric" value={settings.slot_step_minutes} onChange={(e) => setSettings({ ...settings, slot_step_minutes: Number(e.target.value.replace(/\D/g, "")) || 0 })} className={num} />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-muted">Days ahead shown</span>
            <input inputMode="numeric" value={settings.max_days_ahead} onChange={(e) => setSettings({ ...settings, max_days_ahead: Number(e.target.value.replace(/\D/g, "")) || 0 })} className={num} />
          </label>
        </div>
        <p className="text-xs text-muted">
          Who can book: weekly follow-ups for clients in progress or at risk; onboarding for &ldquo;to do&rdquo; clients; assessments for both.
        </p>
        <div className="flex items-center gap-3">
          <button onClick={save} className="rounded-lg bg-navy px-4 py-2 font-medium text-white">
            Save rules
          </button>
          {status && <span className="text-xs text-muted">{status}</span>}
        </div>
      </div>
    </Fold>
  );
}
