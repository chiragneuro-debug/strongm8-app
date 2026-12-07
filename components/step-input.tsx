"use client";

import type { InputHTMLAttributes } from "react";

/** A text box with − and + either side (the week editor's sets, reps, rest and weight). */
export default function StepInput({
  value,
  onValue,
  bump,
  className = "",
  label,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onValue: (v: string) => void;
  bump: (v: string, dir: 1 | -1) => string;
  label: string;
}) {
  const btn = "flex h-8 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-white text-base font-semibold text-navy active:bg-paper";
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={btn} aria-label={`Less ${label}`} onClick={() => onValue(bump(value, -1))}>−</button>
      <input {...rest} aria-label={label} className={`min-w-0 flex-1 ${className}`} value={value} onChange={(e) => onValue(e.target.value)} />
      <button type="button" className={btn} aria-label={`More ${label}`} onClick={() => onValue(bump(value, 1))}>+</button>
    </div>
  );
}
