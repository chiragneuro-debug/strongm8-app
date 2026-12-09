"use client";

import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";

// Cloudflare Turnstile (free CAPTCHA). Renders nothing until
// NEXT_PUBLIC_TURNSTILE_SITE_KEY is set, so the login works before it's switched on.
export const TURNSTILE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id?: string) => void };
declare global {
  interface Window { turnstile?: TS }
}

export type TurnstileHandle = { reset: () => void };

const Turnstile = forwardRef<TurnstileHandle, { onToken: (t: string | null) => void }>(function Turnstile({ onToken }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | undefined>();
  useImperativeHandle(ref, () => ({ reset: () => { onToken(null); if (id.current) window.turnstile?.reset(id.current); } }), [onToken]);

  useEffect(() => {
    if (!TURNSTILE_KEY) return;
    let stop = false;
    const mount = () => {
      if (stop || !box.current || !window.turnstile || id.current) return;
      id.current = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_KEY,
        callback: (t: string) => onToken(t),
        "expired-callback": () => onToken(null),
        "error-callback": () => onToken(null),
      });
    };
    if (window.turnstile) mount();
    else {
      let s = document.getElementById("cf-turnstile") as HTMLScriptElement | null;
      if (!s) {
        s = document.createElement("script");
        s.id = "cf-turnstile";
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true;
        document.head.appendChild(s);
      }
      s.addEventListener("load", mount);
    }
    return () => {
      stop = true;
      if (id.current) window.turnstile?.remove(id.current);
      id.current = undefined;
    };
  }, [onToken]);

  if (!TURNSTILE_KEY) return null;
  return <div ref={box} className="flex justify-center" />;
});

export default Turnstile;
