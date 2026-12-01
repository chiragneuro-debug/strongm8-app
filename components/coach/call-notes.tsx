import { Card, SectionTitle } from "@/components/ui";
import Fold from "@/components/fold";
import { niceDate } from "@/lib/dates";

export type CallNote = { id: string; call_title: string | null; call_at: string; body: string };

/** Coach-only: the "Notes by Gemini" from this client's Google Meet calls. */
export default function CallNotesCard({ notes }: { notes: CallNote[] }) {
  return (
    <Card>
      <SectionTitle>Call notes (Google Meet)</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-muted">Gemini&apos;s notes from your calls, picked up from the calendar every hour. The AI reads these before reviewing a draft.</p>
      {notes.length ? (
        <div className="flex flex-col gap-2">
          {notes.map((n, i) => (
            <Fold key={n.id} flush defaultOpen={i === 0} title={n.call_title ?? "Call"} summary={niceDate(n.call_at.slice(0, 10))}>
              <p className="whitespace-pre-line text-sm text-ink">{n.body}</p>
            </Fold>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">None yet. They appear once a call with Gemini notes is on your calendar (and Meet notes are on in Calendar → Google Calendar).</p>
      )}
    </Card>
  );
}
