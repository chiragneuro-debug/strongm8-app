"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { bookCall, cancelCall, getSlots } from "@/app/actions/booking";
import { Card, SectionTitle } from "@/components/ui";

type T = { code: string; label: string; duration: number };

const dayKey = (t: number, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const dayLabel = (t: number, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).format(new Date(t));
const timeLabel = (t: number, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(t));
const fullLabel = (t: number, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(t));

/** Pick a type, a day and a time. With `reschedule`, moves that booking instead. */
export default function BookingPicker({
  types,
  timeZone,
  reschedule,
  onDone,
}: {
  types: T[];
  timeZone: string;
  reschedule?: { id: string; code: string };
  onDone?: () => void;
}) {
  const router = useRouter();
  const [type, setType] = useState(reschedule?.code ?? types[0]?.code);
  const [slots, setSlots] = useState<number[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function load(code: string) {
    setSlots(null);
    setPick(null);
    setMsg(null);
    try {
      const s = await getSlots(code, { rescheduleId: reschedule?.id });
      setSlots(s ?? []);
      setDay(s?.length ? dayKey(s[0], timeZone) : null);
    } catch (e) {
      setSlots([]);
      setMsg({ ok: false, text: (e as Error).message });
    }
  }
  useEffect(() => {
    if (type) load(type);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const days = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const s of slots ?? []) m.set(dayKey(s, timeZone), [...(m.get(dayKey(s, timeZone)) ?? []), s]);
    return Array.from(m.entries());
  }, [slots, timeZone]);
  const t = types.find((x) => x.code === type);

  async function confirm() {
    if (!pick || !type) return;
    setBusy(true);
    setMsg(null);
    try {
      await bookCall(type, pick, { rescheduleId: reschedule?.id });
      setMsg({ ok: true, text: reschedule ? "Moved. Your calendar invite has been updated." : "Booked. A calendar invite with the Meet link is on its way to your email." });
      setPick(null);
      router.refresh();
      onDone?.();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      load(type);
    } finally {
      setBusy(false);
    }
  }

  const body = (
    <>
      {!reschedule && types.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {types.map((x) => (
            <button
              key={x.code}
              onClick={() => setType(x.code)}
              aria-pressed={type === x.code}
              className={`rounded-full px-3 py-1.5 text-sm ${type === x.code ? "bg-navy text-white" : "border border-line bg-white text-ink"}`}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
      {slots === null && <p className="text-sm text-muted">Finding free times…</p>}
      {slots?.length === 0 && !msg && <p className="text-sm text-muted">No free times in the next two weeks. Message Chirag in Chat and he&apos;ll sort one out.</p>}
      {days.length > 0 && (
        <>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {days.map(([k, list]) => (
              <button
                key={k}
                onClick={() => {
                  setDay(k);
                  setPick(null);
                }}
                aria-pressed={day === k}
                className={`shrink-0 rounded-xl px-3 py-2 text-sm ${day === k ? "bg-navy text-white" : "border border-line bg-white text-ink"}`}
              >
                {dayLabel(list[0], timeZone)}
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {(days.find(([k]) => k === day)?.[1] ?? []).map((s) => (
              <button
                key={s}
                onClick={() => setPick(s)}
                aria-pressed={pick === s}
                className={`rounded-lg py-2 text-sm font-medium ${pick === s ? "bg-navy text-white" : "border border-line bg-white text-navy"}`}
              >
                {timeLabel(s, timeZone)}
              </button>
            ))}
          </div>
        </>
      )}
      {pick && (
        <button disabled={busy} onClick={confirm} className="mt-4 w-full rounded-xl bg-navy py-3 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Booking…" : `${reschedule ? "Move to" : "Book"} ${fullLabel(pick, timeZone)}`}
        </button>
      )}
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-navy" : "text-red-700"}`}>{msg.text}</p>}
    </>
  );

  if (reschedule) return <div className="mt-3 rounded-xl bg-paper p-3">{body}</div>;
  return (
    <Card>
      <SectionTitle>Book {t ? `a ${t.label.toLowerCase()} (${t.duration} min)` : "a call"}</SectionTitle>
      {body}
    </Card>
  );
}

export function UpcomingCall({
  booking,
  label,
  timeZone,
  cancelNoticeHours,
}: {
  booking: { id: string; call_type: string; starts_at: string; ends_at: string; meet_link: string | null };
  label: string;
  timeZone: string;
  cancelNoticeHours: number;
}) {
  const router = useRouter();
  const [moving, setMoving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const start = Date.parse(booking.starts_at);
  const canChange = start - Date.now() > cancelNoticeHours * 3600000;
  const soon = start - Date.now() < 15 * 60000;

  return (
    <li>
      <p className="font-semibold text-ink">{label}</p>
      <p className="text-sm text-ink">{fullLabel(start, timeZone)}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        {booking.meet_link && (
          <a href={booking.meet_link} target="_blank" rel="noreferrer" className={`rounded-lg px-3 py-1.5 font-medium ${soon ? "bg-navy text-white" : "border border-navy text-navy"}`}>
            Join Google Meet
          </a>
        )}
        {canChange ? (
          <>
            <button onClick={() => setMoving((m) => !m)} className="font-medium text-navy">
              {moving ? "Keep this time" : "Move"}
            </button>
            <button
              onClick={async () => {
                if (!confirm(`Cancel your ${label.toLowerCase()} on ${fullLabel(start, timeZone)}?`)) return;
                try {
                  await cancelCall(booking.id);
                  router.refresh();
                } catch (e) {
                  setMsg((e as Error).message);
                }
              }}
              className="text-muted underline underline-offset-2"
            >
              Cancel
            </button>
          </>
        ) : (
          <span className="text-xs text-muted">To change it now, message Chirag in Chat.</span>
        )}
      </div>
      {msg && <p className="mt-1 text-sm text-red-700">{msg}</p>}
      {moving && (
        <BookingPicker
          types={[{ code: booking.call_type, label, duration: Math.round((Date.parse(booking.ends_at) - start) / 60000) }]}
          timeZone={timeZone}
          reschedule={{ id: booking.id, code: booking.call_type }}
          onDone={() => setMoving(false)}
        />
      )}
    </li>
  );
}
