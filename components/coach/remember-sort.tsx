"use client";

import { useEffect } from "react";

/** Keeps the Clients page sort for next time (read on the server from the cookie). */
export default function RememberSort({ value }: { value: string }) {
  useEffect(() => {
    document.cookie = `sm8-client-sort=${encodeURIComponent(value)}; path=/coach; max-age=31536000; samesite=lax`;
  }, [value]);
  return null;
}
