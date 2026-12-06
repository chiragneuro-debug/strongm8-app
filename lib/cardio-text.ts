// How a cardio log reads: its figures, then the client's note. Logs imported
// from Sheets carry an "[imported] " tag (used to find and replace them on a
// re-import) that isn't shown, and a figure already written in the note isn't
// repeated in front of it ("121 bpm · 25.15/km · 121 bpm").

export const IMPORTED = /^\[imported\]\s*/;

export function cardioNote(notes: string | null | undefined) {
  return (notes ?? "").replace(IMPORTED, "").trim() || null;
}

type Log = { duration_minutes?: number | null; distance_km?: number | null; avg_heart_rate?: number | null; notes?: string | null };

const inNote = (note: string | null, n: number) => !!note && new RegExp(`(^|[^\\d.])${String(n).replace(".", "\\.")}(?![\\d])`).test(note);

export function cardioText(l: Log) {
  const note = cardioNote(l.notes);
  return [
    l.duration_minutes != null && !inNote(note, l.duration_minutes) && `${l.duration_minutes} min`,
    l.distance_km != null && !inNote(note, l.distance_km) && `${l.distance_km} km`,
    l.avg_heart_rate != null && !inNote(note, l.avg_heart_rate) && `${l.avg_heart_rate} bpm`,
    note,
  ]
    .filter(Boolean)
    .join(" · ");
}
