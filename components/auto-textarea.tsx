"use client";

import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

/**
 * A text box that grows to show all of its text. Use it for anything people
 * type more than a few words into. `maxHeight` (px) stops it growing past a
 * point; after that it scrolls.
 */
const AutoTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; maxHeight?: number }>(function AutoTextarea(
  { value, className = "", rows = 1, maxHeight, ...rest },
  outer
) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(outer, () => ref.current as HTMLTextAreaElement);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      const h = el.scrollHeight + 2;
      el.style.height = `${maxHeight ? Math.min(h, maxHeight) : h}px`;
      el.style.overflowY = maxHeight && h > maxHeight ? "auto" : "hidden";
    };
    fit();
    // Width changes (rotating the phone, a panel opening) change the line count
    let width = el.clientWidth;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      if (el.clientWidth === width) return; // our own height change
      width = el.clientWidth;
      fit();
    }) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [value, maxHeight]);
  return <textarea ref={ref} rows={rows} value={value} className={`resize-none overflow-hidden ${className}`} {...rest} />;
});

export default AutoTextarea;
