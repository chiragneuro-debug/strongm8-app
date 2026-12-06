"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import WelcomeTour, { TOUR_KEY } from "./welcome-tour";
import { WHATS_NEW_SEEN_KEY, WHATS_NEW_VERSION } from "@/lib/whats-new";

/** Shows the welcome tour on a client's first visit on this device, or on ?tour=1 (from Me). */
export default function TourGate({ live, firstName }: { live: boolean; firstName: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const replay = params.get("tour") === "1";
  useEffect(() => {
    if (replay) setOpen(true);
    else if (live && !localStorage.getItem(TOUR_KEY)) setOpen(true);
  }, [live, replay]);
  if (!open) return null;
  return (
    <WelcomeTour
      firstName={firstName}
      onClose={() => {
        localStorage.setItem(TOUR_KEY, new Date().toISOString());
        // The tour already covers everything on What's new
        if (!replay) localStorage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW_VERSION);
        setOpen(false);
        if (replay) router.replace("/me");
      }}
    />
  );
}
