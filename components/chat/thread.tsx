"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CHAT_READ_EVENT, MEDIA_COLS, MSG_COLS, type MediaRow, type MessageRow } from "@/lib/chat";
import { markThreadRead, registerUpload, retagVideo, sendMessage, setFormReview, setReviewed, videoTagOptions, type TagOption } from "@/app/actions/chat";
import { cachedSignedUrls, isVideo, shrinkPhoto, signedUrls, tooBig, tooLong, uploadFile, videoDuration, VIDEO_LIMIT_TEXT } from "@/lib/upload";
import AutoTextarea from "@/components/auto-textarea";
import { readDraft, writeDraft } from "@/lib/draft-store";

type Me = "client" | "coach";

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export default function ChatThread({
  clientId,
  me,
  otherName,
  initialMessages,
  initialMedia,
  hasMore: initialHasMore,
  focusMediaId,
}: {
  clientId: string;
  me: Me;
  otherName: string;
  initialMessages: MessageRow[];
  initialMedia: MediaRow[];
  hasMore: boolean;
  focusMediaId?: string;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<MessageRow[]>(initialMessages);
  const [media, setMedia] = useState<Record<string, MediaRow>>(() => Object.fromEntries(initialMedia.map((m) => [m.id, m])));
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [text, setText] = useState("");
  // Half-typed message survives leaving the chat
  const draftKey = `chat:${me}:${clientId}`;
  useEffect(() => {
    const d = readDraft<string>(draftKey);
    if (d) setText((t) => t || d);
  }, [draftKey]);
  useEffect(() => writeDraft(draftKey, text.trim() ? text : null), [draftKey, text]);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [upload, setUpload] = useState<{ name: string; progress: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const sb = useMemo(() => createClient(), []);

  // Links already on this device show straight away, before the first paint
  useLayoutEffect(() => {
    const hit = cachedSignedUrls(initialMedia.map((m) => m.storage_path));
    if (Object.keys(hit).length) setUrls((prev) => ({ ...hit, ...prev }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Signed links for any media we don't have a link for yet
  useEffect(() => {
    const missing = Object.values(media).filter((m) => !(m.storage_path in urls)).map((m) => m.storage_path);
    if (missing.length) signedUrls(missing).then((u) => setUrls((prev) => ({ ...prev, ...u })));
  }, [media, urls]);

  const fetchMedia = useCallback(
    async (ids: string[]) => {
      const need = ids.filter((id) => id && !media[id]);
      if (!need.length) return;
      const { data } = await sb.from("media_uploads").select(MEDIA_COLS).in("id", need);
      if (data) setMedia((prev) => ({ ...prev, ...Object.fromEntries((data as MediaRow[]).map((m) => [m.id, m])) }));
    },
    [media, sb]
  );

  // The client's tab badge clears on the spot (no reload of the whole screen,
  // which used to re-fetch the thread right after it opened). Chirag's inbox
  // still refreshes so its unread list stays right.
  const markRead = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    if (me === "client") window.dispatchEvent(new Event(CHAT_READ_EVENT));
    markThreadRead(me === "coach" ? clientId : undefined)
      .then(() => (me === "coach" ? router.refresh() : undefined))
      .catch(() => {});
  }, [clientId, me, router]);

  // Live updates
  useEffect(() => {
    const channel = sb
      .channel(`thread:${clientId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `client_id=eq.${clientId}` }, (payload) => {
        const m = payload.new as MessageRow;
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        fetchMedia([m.media_upload_id ?? "", m.reply_to_media_id ?? ""]);
        if (m.sender !== me) markRead();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `client_id=eq.${clientId}` }, (payload) => {
        const m = payload.new as MessageRow;
        setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, read_at: m.read_at } : x)));
      })
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [clientId, fetchMedia, markRead, me, sb]);

  // Catch up after the phone wakes or the app comes back to the front
  useEffect(() => {
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      const last = messages[messages.length - 1]?.created_at ?? "1970-01-01";
      const { data } = await sb.from("messages").select(MSG_COLS).eq("client_id", clientId).gt("created_at", last).order("created_at");
      if (data?.length) {
        setMessages((prev) => [...prev, ...(data as MessageRow[]).filter((m) => !prev.some((x) => x.id === m.id))]);
        fetchMedia((data as MessageRow[]).flatMap((m) => [m.media_upload_id ?? "", m.reply_to_media_id ?? ""]));
      }
      markRead();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [clientId, fetchMedia, markRead, messages, sb]);

  useEffect(() => {
    if (messages.some((m) => m.sender !== me && !m.read_at)) markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll: to the focused video once, otherwise stay on the newest message.
  // Photos and videos grow once they load, so while the reader is at the
  // bottom the thread keeps itself pinned there; scrolling up lets go.
  const focused = useRef(false);
  // Messages that were unread when the chat opened: they keep their colour
  // while it's open (they're marked read straight away), and the chat opens
  // at the first of them instead of at the bottom.
  const [unread] = useState(() => new Set(initialMessages.filter((m) => m.sender !== me && !m.read_at).map((m) => m.id)));
  const firstUnread = initialMessages.find((m) => unread.has(m.id))?.id;
  const placed = useRef(false);
  const pinned = useRef(!focusMediaId && !firstUnread);
  const anchor = useRef<{ el: Element; top: number; until: number } | null>(null);
  function holdAnchor() {
    const a = anchor.current;
    if (!a) return false;
    if (performance.now() > a.until || !a.el.isConnected) {
      anchor.current = null;
      return false;
    }
    const moved = a.el.getBoundingClientRect().top - a.top;
    if (Math.abs(moved) >= 1) (document.scrollingElement ?? document.documentElement).scrollTop += moved;
    return true;
  }
  const list = useRef<HTMLOListElement>(null);
  // To the very end of the page, not just the last message into view: the
  // typing bar sticks over the bottom of the screen and would cover it.
  const page = () => document.scrollingElement ?? document.documentElement;
  const atEnd = () => page().scrollTop + window.innerHeight >= page().scrollHeight - 1;
  const toBottom = () => {
    page().scrollTop = page().scrollHeight;
  };
  // Only the reader's own scrolling (finger drag, wheel, keys) lets go or
  // re-pins: the page also scrolls by itself as media loads, when we hold a
  // message in place, and as the browser keeps the view steady.
  useEffect(() => {
    let touched = 0;
    const input = () => {
      touched = performance.now();
      anchor.current = null;
    };
    const onScroll = () => {
      if (performance.now() - touched > 1000) return;
      const mark = bottom.current?.getBoundingClientRect();
      pinned.current = !!mark && mark.bottom <= window.innerHeight + 120;
    };
    // After a reload the browser puts back the old scroll position once the
    // page has loaded: go back to the newest message if we're still pinned
    const onLoad = () => requestAnimationFrame(() => pinned.current && toBottom());
    if (document.readyState !== "complete") window.addEventListener("load", onLoad, { once: true });
    const opts = { passive: true } as const;
    const inputs = ["wheel", "touchmove", "keydown"] as const;
    inputs.forEach((e) => window.addEventListener(e, input, opts));
    window.addEventListener("scroll", onScroll, opts);
    return () => {
      window.removeEventListener("load", onLoad);
      inputs.forEach((e) => window.removeEventListener(e, input));
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (holdAnchor()) return;
      if (pinned.current) toBottom();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const lastId = messages[messages.length - 1]?.id;
  useLayoutEffect(() => {
    // On first open, go to the video picked in the inbox, or else to the
    // first unread message, and hold it there while photos and videos above
    // it load. Next.js scrolls a newly opened page to the top just after this
    // runs, so it's re-applied every frame for a moment (until the reader
    // scrolls).
    const holdAt = (el: Element, block: ScrollLogicalPosition) => {
      el.scrollIntoView({ block });
      anchor.current = { el, top: el.getBoundingClientRect().top, until: performance.now() + 5000 };
      const tick = () => holdAnchor() && requestAnimationFrame(tick);
      requestAnimationFrame(tick);
    };
    if (focusMediaId && !focused.current) {
      const el = document.getElementById(`media-${focusMediaId}`);
      if (el) {
        focused.current = placed.current = true;
        pinned.current = false;
        // Near the top, so the whole video fits once it has loaded and grown
        holdAt(el, "start");
        return;
      }
    }
    if (!placed.current && firstUnread) {
      placed.current = true;
      const el = document.getElementById("unread-start");
      if (el) {
        holdAt(el, "start");
        return;
      }
    }
    // Your own comment on a photo or video, sent while you're up the thread
    // looking at it: stay there and let the reader scroll on their own.
    const last = messages[messages.length - 1];
    if (placed.current && !pinned.current && last?.sender === me && last.reply_to_media_id) return;
    placed.current = true;
    // A new message at the end: show it (older ones loaded above don't move the view)
    pinned.current = true;
    toBottom();
    // Same for the bottom: keep it there through Next.js's scroll-to-top
    const until = performance.now() + 1000;
    const tick = () => {
      if (!pinned.current || performance.now() > until) return;
      if (!atEnd()) toBottom();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [lastId, focusMediaId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keeps the message you were reading in place when older ones load above
  // it, including while their photos and videos arrive and grow (iPhones
  // don't do this by themselves). Lets go when the reader scrolls, or after 5s.
  useLayoutEffect(() => {
    holdAnchor();
  }, [messages[0]?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadEarlier() {
    const first = messages[0]?.created_at;
    if (!first) return;
    const { data } = await sb.from("messages").select(MSG_COLS).eq("client_id", clientId).lt("created_at", first).order("created_at", { ascending: false }).limit(50);
    const older = ((data ?? []) as MessageRow[]).reverse();
    setHasMore(older.length === 50);
    pinned.current = false;
    const top = list.current?.querySelector("li[data-msg]");
    if (top) {
      anchor.current = { el: top, top: top.getBoundingClientRect().top, until: performance.now() + 5000 };
      // Re-check every frame while held, so nothing visibly jumps in between
      const tick = () => holdAnchor() && requestAnimationFrame(tick);
      requestAnimationFrame(tick);
    }
    setMessages((prev) => [...older, ...prev]);
    fetchMedia(older.flatMap((m) => [m.media_upload_id ?? "", m.reply_to_media_id ?? ""]));
  }

  async function send() {
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const m = await sendMessage({ clientId: me === "coach" ? clientId : undefined, body: text, replyToMediaId: replyTo ?? undefined });
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setText("");
      setReplyTo(null);
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : "You're offline. Your message wasn't sent.");
    } finally {
      setSending(false);
    }
  }

  async function attach(file: File) {
    setError(null);
    const big = tooBig(file) ?? (await tooLong(file));
    if (big) return setError(big);
    const doc = !file.type.startsWith("image/") && !isVideo(file);
    const f = isVideo(file) ? file : await shrinkPhoto(file);
    abort.current = new AbortController();
    setUpload({ name: isVideo(f) ? "video" : doc ? "document" : "photo", progress: 0 });
    try {
      const duration = isVideo(f) ? await videoDuration(f) : null;
      const { path, contentType } = await uploadFile(clientId, f, (p) => setUpload((u) => u && { ...u, progress: p }), abort.current.signal);
      const { media: row } = await registerUpload({
        clientId: me === "coach" ? clientId : undefined,
        path,
        kind: "chat_attachment",
        mime: contentType,
        size: f.size,
        duration,
        caption: text.trim() || (doc ? file.name : null),
      });
      setMedia((prev) => ({ ...prev, [row.id]: row }));
      const m = await sendMessage({ clientId: me === "coach" ? clientId : undefined, body: text.trim() || (doc ? file.name : text), mediaId: row.id });
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setText("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpload(null);
      abort.current = null;
    }
  }

  // Form review: correct, or needs improvement (with a note that goes to the client)
  const [improving, setImproving] = useState<{ id: string; note: string } | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  async function review(id: string, verdict: "approved" | "needs_work", note?: string) {
    setReviewing(id);
    setError(null);
    try {
      const r = await setFormReview(id, verdict, note);
      setMedia((prev) => ({ ...prev, [id]: { ...prev[id], reviewed_at: new Date().toISOString(), form_verdict: verdict, form_note: verdict === "needs_work" ? note?.trim() || null : null, form_week: r.week } }));
      if (r.message) setMessages((prev) => (prev.some((x) => x.id === r.message!.id) ? prev : [...prev, r.message!]));
      setImproving(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReviewing(null);
    }
  }
  // Moving a video to the right exercise when the client tagged it wrong
  const [tagging, setTagging] = useState<{ id: string; options: TagOption[] | null; exId: string; set: number | null; busy?: boolean } | null>(null);
  async function startTagging(id: string) {
    const md = media[id];
    setTagging({ id, options: null, exId: md.exercise_prescription_id ?? "", set: md.set_number ?? null });
    try {
      const options = await videoTagOptions(clientId);
      setTagging((t) => (t && t.id === id ? { ...t, options, exId: t.exId && options.some((o) => o.id === t.exId) ? t.exId : options[0]?.id ?? "" } : t));
    } catch (e) {
      setError((e as Error).message);
      setTagging(null);
    }
  }
  async function saveTag() {
    if (!tagging?.exId) return;
    const id = tagging.id;
    const old = media[id]?.caption ?? null;
    setTagging({ ...tagging, busy: true });
    try {
      const r = await retagVideo(id, tagging.exId, tagging.set);
      setMedia((prev) => ({ ...prev, [id]: { ...prev[id], caption: r.caption, exercise_prescription_id: r.exerciseId, set_number: r.setNumber, form_week: r.formWeek ?? prev[id].form_week } }));
      setMessages((prev) => prev.map((x) => (x.media_upload_id === id && x.body === old ? { ...x, body: r.caption } : x)));
      setTagging(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setTagging((t) => t && { ...t, busy: false });
    }
  }

  async function undoReview(id: string) {
    setMedia((prev) => ({ ...prev, [id]: { ...prev[id], reviewed_at: null, form_verdict: null, form_note: null, form_week: null } }));
    await setReviewed(id, false).catch(() => {});
    router.refresh();
  }

  let lastDay = "";
  return (
    <div className="-mb-[3.25rem] flex min-h-[60vh] flex-col md:-mb-10">
      <ol ref={list} className="flex flex-1 flex-col gap-2 pb-4 [overflow-anchor:none]">
        {hasMore && (
          <li className="text-center">
            <button onClick={loadEarlier} className="text-sm font-medium text-navy">
              Show earlier messages
            </button>
          </li>
        )}
        {messages.length === 0 && (
          <li className="py-10 text-center text-sm text-muted">
            {me === "client" ? `Questions, how a session went, a form video: send it here and ${otherName} will reply. ${VIDEO_LIMIT_TEXT}` : `No messages with ${otherName} yet.`}
          </li>
        )}
        {messages.map((m) => {
          const d = dayLabel(m.created_at);
          const showDay = d !== lastDay;
          lastDay = d;
          const mine = m.sender === me;
          const md = m.media_upload_id ? media[m.media_upload_id] : null;
          const about = m.reply_to_media_id ? media[m.reply_to_media_id] : null;
          return (
            <li key={m.id} data-msg className="flex flex-col">
              {showDay && <p className="my-2 text-center text-xs font-medium text-muted">{d}</p>}
              {m.id === firstUnread && (
                <p id="unread-start" className="my-2 flex scroll-mt-24 items-center gap-2 text-xs font-semibold text-[#9A5419]">
                  <span className="h-px flex-1 bg-amber/50" />
                  {unread.size === 1 ? "1 new message" : `${unread.size} new messages`}
                  <span className="h-px flex-1 bg-amber/50" />
                </p>
              )}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  id={md ? `media-${md.id}` : undefined}
                  className={`max-w-[85%] scroll-mt-24 rounded-2xl px-3 py-2 text-[15px] ${
                    mine ? "rounded-br-md bg-navy text-white" : unread.has(m.id) ? "rounded-bl-md border border-amber/50 bg-amber-tint text-ink" : "rounded-bl-md border border-line bg-white text-ink"
                  } ${md && focusMediaId === md.id ? "ring-2 ring-amber" : ""}`}
                >
                  {about && (
                    <button
                      onClick={() => document.getElementById(`media-${about.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" })}
                      className={`mb-1.5 block w-full rounded-lg px-2 py-1 text-left text-xs ${mine ? "bg-white/15 text-white/90" : "bg-navy-tint text-navy"}`}
                    >
                      ▶ About {me === "client" ? "your" : "the"} video{about.caption ? `: ${about.caption}` : ""}
                    </button>
                  )}
                  {md && <MediaView m={md} url={urls[md.storage_path]} big={me === "coach"} />}
                  {m.body && (!md || m.body !== md.caption || md.kind !== "form_video") && !(md && md.mime_type && !md.mime_type.startsWith("image/") && !md.mime_type.startsWith("video/") && m.body === md.caption) && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  {md?.kind === "form_video" && (
                    <p className={`text-sm font-medium ${mine ? "text-white" : "text-ink"}`}>
                      Form video{md.caption ? `: ${md.caption}` : ""}
                    </p>
                  )}
                  <p className={`mt-0.5 text-right text-[11px] ${mine ? "text-white/70" : "text-muted"}`}>
                    {time(m.created_at)}
                    {mine && m.read_at ? " · Seen" : ""}
                  </p>
                </div>
              </div>
              {md?.kind === "form_video" && md.form_verdict && (
                <p className={`mt-1 text-xs font-medium ${mine ? "self-end pr-1" : "pl-1"} ${md.form_verdict === "approved" ? "text-done" : "text-[#9A5419]"}`}>
                  {md.form_verdict === "approved"
                    ? `✓ Form approved${md.form_week ? ` in Week ${md.form_week}` : ""}`
                    : `Form needs improvement${md.form_note && me === "coach" ? `: ${md.form_note}` : ""}`}
                  {me === "coach" && (
                    <button onClick={() => undoReview(md.id)} className="ml-2 font-normal text-muted underline">
                      change
                    </button>
                  )}
                </p>
              )}
              {me === "coach" && md?.kind === "form_video" && !mine && (
                tagging?.id === md.id ? (
                  <div className="mt-1 flex max-w-[85%] flex-col gap-1.5 rounded-xl border border-navy/30 bg-navy-tint p-2 text-xs">
                    <p className="font-semibold text-ink">Which exercise is this video?</p>
                    {!tagging.options ? (
                      <p className="text-muted">Loading their exercises…</p>
                    ) : !tagging.options.length ? (
                      <p className="text-muted">No live weeks to choose from.</p>
                    ) : (
                      <>
                        <select
                          aria-label="Exercise"
                          value={tagging.exId}
                          onChange={(e) => setTagging({ ...tagging, exId: e.target.value, set: tagging.set && tagging.set <= (tagging.options!.find((o) => o.id === e.target.value)?.sets ?? 0) ? tagging.set : null })}
                          className="w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm text-ink"
                        >
                          {Array.from(new Set(tagging.options.map((o) => `Week ${o.week} · ${o.session}`))).map((g) => (
                            <optgroup key={g} label={g}>
                              {tagging.options!.filter((o) => `Week ${o.week} · ${o.session}` === g).map((o) => (
                                <option key={o.id} value={o.id}>{o.name}</option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="mr-0.5 text-muted">Set</span>
                          {Array.from({ length: tagging.options.find((o) => o.id === tagging.exId)?.sets ?? 0 }, (_, i) => (
                            <button key={i} onClick={() => setTagging({ ...tagging, set: tagging.set === i + 1 ? null : i + 1 })} aria-pressed={tagging.set === i + 1}
                              className={`h-7 min-w-7 rounded-md px-2 text-sm ${tagging.set === i + 1 ? "bg-navy text-white" : "border border-line bg-white text-ink"}`}>
                              {i + 1}
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-3">
                          <button disabled={tagging.busy || !tagging.exId} onClick={saveTag} className="rounded-lg bg-navy px-3 py-1.5 font-semibold text-white disabled:opacity-50">
                            {tagging.busy ? "Saving…" : "Save"}
                          </button>
                          <button onClick={() => setTagging(null)} className="text-muted">Cancel</button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <button onClick={() => startTagging(md.id)} className="mt-1 self-start pl-1 text-xs text-muted underline">
                    Wrong exercise? Change it
                  </button>
                )
              )}
              {me === "coach" && md?.kind === "form_video" && !mine && !md.form_verdict && (
                <div className="mt-1 flex flex-col gap-1.5 pl-1 text-xs">
                  {improving?.id === md.id ? (
                    <div className="flex max-w-[85%] flex-col gap-1.5 rounded-xl border border-amber/50 bg-amber-tint p-2">
                      <AutoTextarea
                        autoFocus
                        rows={2}
                        value={improving.note}
                        onChange={(e) => setImproving({ id: md.id, note: e.target.value })}
                        placeholder="What should they work on? They'll see this in Chat and on their plan."
                        className="w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm text-ink"
                      />
                      <div className="flex gap-3">
                        <button disabled={reviewing === md.id || !improving.note.trim()} onClick={() => review(md.id, "needs_work", improving.note)} className="rounded-lg bg-amber px-3 py-1.5 font-semibold text-white disabled:opacity-50">
                          {reviewing === md.id ? "Saving…" : "Send"}
                        </button>
                        <button onClick={() => setImproving(null)} className="text-muted">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button disabled={reviewing === md.id} onClick={() => review(md.id, "approved")} className="rounded-lg border border-done/40 bg-done-tint px-2.5 py-1 font-semibold text-done disabled:opacity-50">
                        ✓ Form correct
                      </button>
                      <button onClick={() => setImproving({ id: md.id, note: "" })} className="rounded-lg border border-amber/50 bg-amber-tint px-2.5 py-1 font-semibold text-[#9A5419]">
                        Needs improvement
                      </button>
                      <button onClick={() => setReplyTo(md.id)} className="font-medium text-navy">
                        Reply
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
        <div ref={bottom} />
      </ol>

      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-4 border-t border-line bg-paper/95 px-4 py-2 backdrop-blur md:bottom-0">
        {error && <p className="mb-1.5 text-sm text-red-700">{error}</p>}
        {replyTo && media[replyTo] && (
          <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg bg-navy-tint px-3 py-1.5 text-xs text-navy">
            <span className="truncate">Replying about: {media[replyTo].caption ?? "form video"}</span>
            <button onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="font-bold">
              ✕
            </button>
          </div>
        )}
        {upload && (
          <div className="mb-1.5 flex items-center gap-2 text-xs text-muted">
            <span className="shrink-0">Sending {upload.name}… {Math.round(upload.progress * 100)}%</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <div className="h-full bg-navy transition-[width]" style={{ width: `${upload.progress * 100}%` }} />
            </div>
            <button onClick={() => abort.current?.abort()} className="shrink-0 font-medium text-navy">
              Cancel
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <button
            onClick={() => fileInput.current?.click()}
            disabled={!!upload}
            aria-label="Attach a photo or video"
            className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-white text-xl text-navy disabled:opacity-40"
          >
            +
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,video/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.ppt,.pptx,.rtf,.pages,.numbers,.key,.zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) attach(f);
            }}
          />
          <AutoTextarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 768px)").matches) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            maxHeight={160}
            placeholder={replyTo ? "Your comment on the video" : `Message ${otherName}`}
            className="min-w-0 flex-1 resize-none rounded-2xl border border-line bg-white px-3 py-2 text-base outline-none focus:border-navy"
          />
          <button
            onClick={send}
            disabled={!text.trim() || sending}
            className="mb-0.5 h-10 shrink-0 rounded-full bg-navy px-4 text-sm font-semibold text-white disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

// True once the element comes within a screen or so of the view, then stays true.
function useNear<T extends Element>() {
  const [el, setEl] = useState<T | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [el, near]);
  return [setEl, near] as const;
}

export function MediaView({ m, url, className = "", big = false }: { m: MediaRow; url?: string; className?: string; big?: boolean }) {
  const video = (m.mime_type ?? "").startsWith("video/") || m.kind === "form_video";
  // Videos far up the thread don't fetch anything until scrolled towards
  const [nearRef, near] = useNear<HTMLDivElement>();
  if (url === "")
    return (
      <div className={`mb-1.5 flex aspect-video w-60 max-w-full items-center justify-center rounded-lg bg-black/10 px-4 text-center text-xs ${className}`}>
        {video ? "Video" : "File"} not available. It may not have finished uploading.
      </div>
    );
  if (!url) return <div className={`mb-1.5 flex aspect-video w-60 max-w-full items-center justify-center rounded-lg bg-black/10 text-xs ${className}`}>Loading…</div>;
  if (video && !near)
    return <div ref={nearRef} className={`mb-1.5 aspect-video w-64 max-w-full rounded-lg bg-black ${className}`} />;
  if (video)
    return (
      // #t=0.1 makes iPhones show the first frame instead of a black box.
      // big (the coach's chat on a laptop or desktop): shown at the video's own
      // shape, up to 70% of the window's height and the bubble's width, so a
      // form video can be judged without going full screen. Phones keep the
      // small box (full screen is a tap away).
      <video
        controls
        playsInline
        preload="metadata"
        src={`${url}#t=0.1`}
        className={`mb-1.5 max-h-80 w-64 max-w-full rounded-lg bg-black ${big ? "md:max-h-[70vh] md:w-auto" : ""} ${className}`}
      />
    );
  if (!(m.mime_type ?? "").startsWith("image/") && m.mime_type)
    return (
      <a href={url} target="_blank" rel="noreferrer" className={`mb-1.5 flex items-center gap-2 rounded-lg bg-black/10 px-3 py-2 text-sm font-medium underline ${className}`}>
        <span aria-hidden>📄</span>
        <span className="break-all">{m.caption || `Open ${(m.storage_path.split(".").pop() ?? "file").toUpperCase()} file`}</span>
      </a>
    );
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} decoding="async" alt={m.caption ?? "Photo"} className={`mb-1.5 max-h-80 w-64 max-w-full rounded-lg object-cover ${className}`} />
    </a>
  );
}
