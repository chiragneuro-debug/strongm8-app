"use client";

import { useState } from "react";
import { saveNotificationSettings } from "@/app/actions/chat";
import type { NotificationSettings } from "@/lib/chat";

const ROWS: { key: keyof Omit<NotificationSettings, "reminder_hour">; label: string; help: string; clientOnly?: boolean }[] = [
  { key: "messages", label: "Messages", help: "New chat messages and comments on your videos" },
  { key: "new_week", label: "New week", help: "When your next week is ready", clientOnly: true },
  { key: "reminders", label: "Reminders", help: "Log today's weight and food, weekly feedback due", clientOnly: true },
  { key: "email", label: "Email if notifications are off", help: "For messages and a new week, when this phone can't get notifications" },
];

const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });

export default function NotificationSettingsForm({ initial, coach = false }: { initial: NotificationSettings; coach?: boolean }) {
  const [s, setS] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);

  async function update(next: NotificationSettings) {
    setS(next);
    setStatus("Saving…");
    try {
      await saveNotificationSettings(next);
      setStatus("Saved");
    } catch (e) {
      setStatus((e as Error).message);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-3">
      {ROWS.filter((r) => !(coach && r.clientOnly)).map((r) => (
        <label key={r.key} className="flex items-start justify-between gap-3">
          <span>
            <span className="block text-sm font-medium text-ink">{r.label}</span>
            <span className="block text-xs text-muted">{r.help}</span>
          </span>
          <input
            type="checkbox"
            checked={s[r.key]}
            onChange={(e) => update({ ...s, [r.key]: e.target.checked })}
            className="mt-1 h-5 w-5 shrink-0 accent-navy"
          />
        </label>
      ))}
      {!coach && s.reminders && (
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="font-medium text-ink">Reminder time</span>
          <select
            value={s.reminder_hour}
            onChange={(e) => update({ ...s, reminder_hour: Number(e.target.value) })}
            className="rounded-lg border border-line bg-white px-2 py-1.5"
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
          </select>
        </label>
      )}
      {status && <p className="text-xs text-muted">{status}</p>}
    </div>
  );
}
