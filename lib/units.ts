// The small things every weight calculation shares. No imports, so any file
// can use them without a loop of imports.

export type Unit = "kg" | "lb";

export const toUnit = (w: number, from: Unit, to: Unit) => (from === to ? w : from === "kg" ? w * 2.20462 : w / 2.20462);

/** One name for an exercise however it was typed: "Pull Ups", "pull up". */
export const exerciseKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ").replace(/s$/, "");
