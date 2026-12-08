"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { sendTestNotification } from "@/app/actions/chat";

// Turning on push notifications for this phone or browser.
//
// iPhone: push works only once StrongM8 is on the Home Screen and opened from
// there, so until then this shows the "Add to Home Screen" steps instead.

type State = "loading" | "unsupported" | "ios-install" | "off" | "denied" | "on" | "no-key";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const DISMISS_KEY = "sm8-push-banner-dismissed";

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}
function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function save(sub: PushSubscription) {
  const json = sub.toJSON();
  const sb = createClient();
  const { error } = await sb.rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? "",
    p_auth: json.keys?.auth ?? "",
    p_user_agent: navigator.userAgent,
  });
  if (error) throw new Error(error.message);
}

/** Removes this device's subscription (used on sign-out too). */
export async function turnOffPushHere() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  } catch {
    /* ignore */
  }
}

export function usePushState() {
  const [state, setState] = useState<State>("loading");
  useEffect(() => {
    (async () => {
      if (!VAPID) return setState("no-key");
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) return setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      if (isIos() && !isStandalone()) return setState("ios-install");
      if (Notification.permission === "denied") return setState("denied");
      if (Notification.permission === "granted") {
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        // The server removes a subscription the push service says has expired
        // (410). If this phone's is gone, get a fresh one instead of saving
        // the dead one again.
        if (sub) {
          const { data, error } = await createClient().from("push_subscriptions").select("id").eq("endpoint", sub.endpoint).maybeSingle();
          if (!error && !data) {
            await sub.unsubscribe().catch(() => false);
            sub = null;
          }
        }
        sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) });
        await save(sub).catch(() => {});
        return setState("on");
      }
      setState("off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID!) });
    await save(sub);
    setState("on");
  }
  async function disable() {
    await turnOffPushHere();
    setState("off");
  }
  return { state, enable, disable };
}

function IosSteps() {
  return (
    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink">
      <li>
        Open <span className="font-semibold">app.strongm8.com</span> in <span className="font-semibold">Safari</span>.
      </li>
      <li>
        Tap the <span className="font-semibold">Share</span> button (the square with an arrow).
      </li>
      <li>
        Scroll down and tap <span className="font-semibold">Add to Home Screen</span>, then <span className="font-semibold">Add</span>.
      </li>
      <li>Open StrongM8 from your Home Screen and come back here.</li>
    </ol>
  );
}

/**
 * compact: a banner that only shows while notifications are off, and can be dismissed.
 * flag: like compact, but can't be dismissed: stays on Today until notifications are on.
 * full: the Me → Notifications card.
 */
export default function PushSetup({ compact = false, flag = false }: { compact?: boolean; flag?: boolean }) {
  const { state, enable, disable } = usePushState();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => setDismissed(localStorage.getItem(DISMISS_KEY) === "1"), []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (flag) {
    if (!["off", "ios-install", "denied"].includes(state)) return null;
    return (
      <div className="mb-4 rounded-2xl border border-amber/60 bg-amber/10 px-4 py-3">
        <p className="text-sm font-semibold text-ink">Notifications are off</p>
        <p className="mt-0.5 text-sm text-muted">Turn them on so you hear about replies from Chirag, your new week and reminders.</p>
        {state === "ios-install" && (
          <>
            <p className="mt-2 text-sm text-ink">On iPhone, notifications work once StrongM8 is on your Home Screen:</p>
            <IosSteps />
          </>
        )}
        {state === "denied" && (
          <p className="mt-2 text-sm text-ink">
            They&apos;re blocked for StrongM8. Open your phone&apos;s <span className="font-semibold">Settings → Notifications → StrongM8</span> and allow
            them (on Android or a browser, the site settings), then reopen the app.
          </p>
        )}
        {state === "off" && (
          <button disabled={busy} onClick={() => run(enable)} className="mt-2 rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
            Turn on notifications
          </button>
        )}
        {msg && <p className="mt-1 text-sm text-red-700">{msg}</p>}
      </div>
    );
  }

  if (compact) {
    if (dismissed || !["off", "ios-install"].includes(state)) return null;
    return (
      <div className="mb-4 rounded-2xl border border-navy-light/50 bg-navy-tint px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-navy">Get a notification when there&apos;s a reply</p>
          <button
            aria-label="Hide"
            className="text-sm text-muted"
            onClick={() => {
              localStorage.setItem(DISMISS_KEY, "1");
              setDismissed(true);
            }}
          >
            ✕
          </button>
        </div>
        {state === "ios-install" ? (
          <>
            <p className="mt-1 text-sm text-ink">On iPhone, notifications work once StrongM8 is on your Home Screen:</p>
            <IosSteps />
          </>
        ) : (
          <button disabled={busy} onClick={() => run(enable)} className="mt-2 rounded-lg bg-navy px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
            Turn on notifications
          </button>
        )}
        {msg && <p className="mt-1 text-sm text-red-700">{msg}</p>}
      </div>
    );
  }

  return (
    <div>
      {state === "loading" && <p className="text-sm text-muted">Checking…</p>}
      {state === "no-key" && <p className="text-sm text-muted">Notifications aren&apos;t set up on the server yet.</p>}
      {state === "unsupported" && <p className="text-sm text-muted">This browser can&apos;t show notifications. You&apos;ll get emails instead.</p>}
      {state === "ios-install" && (
        <>
          <p className="text-sm text-ink">On iPhone, notifications work once StrongM8 is on your Home Screen:</p>
          <IosSteps />
        </>
      )}
      {state === "denied" && (
        <p className="text-sm text-ink">
          Notifications are blocked for StrongM8. Turn them on in your phone&apos;s <span className="font-semibold">Settings → Notifications → StrongM8</span>{" "}
          (or the site settings in your browser), then reopen the app.
        </p>
      )}
      {state === "off" && (
        <button disabled={busy} onClick={() => run(enable)} className="rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          Turn on notifications on this phone
        </button>
      )}
      {state === "on" && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-medium text-ink">✓ On for this phone</span>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = await sendTestNotification();
                setMsg(r.message);
              })
            }
            className="font-medium text-navy"
          >
            Send a test
          </button>
          <button disabled={busy} onClick={() => run(disable)} className="text-muted underline underline-offset-2">
            Turn off here
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
    </div>
  );
}
