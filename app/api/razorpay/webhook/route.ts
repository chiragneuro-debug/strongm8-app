import { NextResponse } from "next/server";
import { recordOnboardingFee } from "@/lib/onboarding-pay";
import { createAdminClient } from "@/lib/supabase/admin";
import { validWebhook, toDate, toIso, type RzPayment, type RzSubscription } from "@/lib/razorpay";
import { matchClient, saveSubscription, tidyClient } from "@/lib/billing";
import { coachUserIds, notifyUser } from "@/lib/notify";
import { isLoosePayment, recordLoosePayment } from "@/lib/manual-pay";

// Razorpay calls this for subscription events (set up in Razorpay: Settings →
// Webhooks, URL https://app.strongm8.com/api/razorpay/webhook, the subscription.*
// events, and the secret in Vercel as RAZORPAY_WEBHOOK_SECRET).
// Checked with the webhook secret; each event is handled once.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

type Body = {
  event: string;
  payload: { subscription?: { entity: RzSubscription }; payment?: { entity: RzPayment } };
};

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validWebhook(raw, req.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "server not configured" }, { status: 500 });

  const body = JSON.parse(raw) as Body;
  const eventId = req.headers.get("x-razorpay-event-id") ?? `${body.event}:${body.payload.subscription?.entity.id}:${body.payload.payment?.entity.id ?? ""}`;
  const { data: fresh } = await admin
    .from("billing_events")
    .upsert({ id: eventId, event: body.event, payload: body }, { onConflict: "id", ignoreDuplicates: true })
    .select("id");
  if (!fresh?.length) return NextResponse.json({ ok: true, duplicate: true });

  try {
    // The onboarding fee (a one-time order payment)
    const pay = body.payload.payment?.entity;
    const payNotes = pay && !Array.isArray(pay.notes) ? pay.notes ?? {} : {};
    if (pay && body.event === "payment.captured" && payNotes.purpose === "onboarding" && payNotes.client_id) {
      await recordOnboardingFee(admin, payNotes.client_id, pay);
      return NextResponse.json({ ok: true, onboarding: true });
    }
    // A payment link or other one-off payment: for a client who pays by hand, paid by them or a listed payer
    if (pay && body.event === "payment.captured" && isLoosePayment(pay)) {
      const clientId = await recordLoosePayment(admin, pay);
      if (!clientId) await admin.from("billing_events").update({ error: "not recorded: no single manual-pay client matches this payer, or already recorded" }).eq("id", eventId);
      return NextResponse.json({ ok: true, loose: true, matched: !!clientId });
    }
    const sub = body.payload.subscription?.entity;
    if (!sub) return NextResponse.json({ ok: true, ignored: body.event });
    const payment = body.payload.payment?.entity;
    const clientId = await matchClient(admin, sub, payment?.email);
    if (!clientId) {
      await admin.from("billing_events").update({ error: "no client matches this subscription" }).eq("id", eventId);
      return NextResponse.json({ ok: true, unmatched: true });
    }
    const row = await saveSubscription(admin, sub, clientId);

    if (payment && body.event === "subscription.charged") {
      await admin.from("payments").upsert(
        {
          client_id: clientId,
          subscription_id: row.id,
          razorpay_payment_id: payment.id,
          razorpay_invoice_id: payment.invoice_id,
          amount_minor: payment.amount,
          currency: payment.currency,
          status: payment.status,
          method: payment.method,
          covers_from: toDate(sub.current_start),
          covers_to: toDate(sub.current_end),
          paid_at: toIso(payment.created_at),
        },
        { onConflict: "razorpay_payment_id" }
      );
    }

    const { data: client } = await admin.from("clients").select("name, currency, auth_user_id").eq("id", clientId).single();
    await tidyClient(admin, clientId, client!.currency);

    // A renewal that failed for good: tell the client and the coach
    if (body.event === "subscription.halted") {
      if (client?.auth_user_id) {
        await notifyUser(admin, client.auth_user_id, "reminders", { title: "Your weekly payment didn't go through", body: "Tap to pay now and keep your coaching running.", url: "/today", tag: "payment" }, { once: `halted:${sub.id}:${sub.current_start}` });
      }
      for (const uid of await coachUserIds(admin)) {
        await notifyUser(admin, uid, "messages", { title: `${client?.name}: payment failed`, body: "Razorpay stopped retrying their weekly payment.", url: "/coach/payments", tag: "payment" }, { once: `halted:${sub.id}:${sub.current_start}` });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("razorpay webhook", body.event, message);
    // 500 so Razorpay retries later; forget the event so the retry is handled
    await admin.from("billing_events").delete().eq("id", eventId);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
