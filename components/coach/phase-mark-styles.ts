import type { Mark } from "@/lib/phase-marks";

// How a week's mark is drawn in the phase review: a sign in a small square, so
// it reads without colour too. Kept under components/ so the styles are built
// (the style scanner reads app/ and components/ only), and outside the
// browser-side file so the server-side legend can use it.
export const MARK_SIGN: Record<Mark, string> = { ahead: "↑", hit: "✓", near: "~", behind: "↓", missed: "×", open: "…", none: "–" };
export const MARK_STYLE: Record<Mark, string> = {
  ahead: "bg-done text-white",
  hit: "bg-done-tint text-done",
  near: "bg-amber-tint text-[#9A5419]",
  behind: "bg-[#9A5419] text-white",
  missed: "border border-[#9A5419] bg-white text-[#9A5419]",
  open: "border border-dashed border-muted bg-white text-muted",
  none: "text-muted",
};
