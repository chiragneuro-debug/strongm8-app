// The words for the phase review's marks and results (lib/phase-analysis.ts).
// On their own so the browser's part of the table doesn't pull the rules in.

/** One week of one exercise against its own prescription. */
export type Mark = "ahead" | "hit" | "near" | "behind" | "missed" | "open" | "none";
/** An exercise over the phase: its est. 1RM against the last phase of the kind, or the work done when it has none. */
export type Verdict = "up" | "held" | "down" | "new" | "done" | "partly" | "short" | "little";

export const MARK_TEXT: Record<Mark, string> = { ahead: "Ahead of plan", hit: "On plan", near: "Just short", behind: "Behind plan", missed: "Not done", open: "Week still running", none: "Not planned" };
export const VERDICT_TEXT: Record<Verdict, string> = { up: "Up", held: "Held", down: "Down", new: "New", done: "Done in full", partly: "Mostly done", short: "Fell short", little: "Too little" };
