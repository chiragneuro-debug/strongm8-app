"use client";

import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

/** A text box that grows to show all of its text (no scrolling inside a 2-line box). */
export default function AutoTextarea({ value, className = "", rows = 1, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return <textarea ref={ref} rows={rows} value={value} className={`resize-none overflow-hidden ${className}`} {...rest} />;
}
