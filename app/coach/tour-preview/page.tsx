"use client";

import { useState } from "react";
import WelcomeTour from "@/components/welcome-tour";

// Coach-only preview of the clients' first-sign-in tour (the coach layout
// already restricts this route to the coach).
export default function TourPreview() {
  const [open, setOpen] = useState(true);
  return open ? (
    <WelcomeTour firstName="Vishal" onClose={() => setOpen(false)} />
  ) : (
    <div className="p-6 text-sm">
      Tour closed. <button className="font-medium text-navy" onClick={() => setOpen(true)}>Show it again</button>
    </div>
  );
}
