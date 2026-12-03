"use client";

import { useEffect } from "react";
import { WHATS_NEW_SEEN_KEY, WHATS_NEW_VERSION } from "@/lib/whats-new";

/** Opening the page counts as seen: the Today card goes away. */
export default function MarkSeen() {
  useEffect(() => {
    localStorage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW_VERSION);
  }, []);
  return null;
}
