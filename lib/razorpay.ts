// Razorpay, server side only. Uses the REST API with the key id + secret
// (Vercel env RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) and checks webhooks with
// RAZORPAY_WEBHOOK_SECRET. No SDK: a handful of calls.

import { createHmac, timingSafeEqual } from "node:crypto";

const API = "https://api.razorpay.com/v1";

export class NotConfigured extends Error {
  constructor() {
    super("Payments aren't set up on the server yet.");
  }
}

function keys() {
  const id = process.env.RAZORPAY_KEY_ID?.trim();
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!id || !secret) throw new NotConfigured();
  return { id, secret };
}

export function razorpayConfigured() {
  return !!process.env.RAZORPAY_KEY_ID?.trim() && !!process.env.RAZORPAY_KEY_SECRET?.trim();
}

export function publicKeyId() {
  return process.env.RAZORPAY_KEY_ID?.trim() ?? null;
}

async function api<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const { id, secret } = keys();
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
  if (!res.ok) throw new Error(`Razorpay: ${json.error?.description ?? res.status}`);
  return json;
}

export type RzSubscription = {
  id: string;
  plan_id: string;
  customer_id: string | null;
  status: string; // created authenticated active pending halted cancelled completed expired paused
  current_start: number | null;
  current_end: number | null;
  charge_at: number | null;
  start_at: number | null;
  ended_at: number | null;
  paid_count: number;
  payment_method: string | null;
  short_url: string | null;
  has_scheduled_changes?: boolean;
  notes: Record<string, string> | [];
};
export type RzPlan = { id: string; period: string; interval: number; item: { amount: number; currency: string; name: string } };
export type RzPayment = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  method: string;
  email: string | null;
  contact?: string | null;
  customer_id?: string | null;
  invoice_id: string | null;
  created_at: number;
  error_description: string | null;
  order_id?: string | null;
  notes?: Record<string, string> | [];
};

export const getSubscription = (id: string) => api<RzSubscription>("GET", `/subscriptions/${id}`);
export const getPlan = (id: string) => api<RzPlan>("GET", `/plans/${id}`);
export const getCustomer = (id: string) => api<{ id: string; email: string | null; contact: string | null; name: string | null }>("GET", `/customers/${id}`);

export async function listSubscriptions() {
  const all: RzSubscription[] = [];
  for (let skip = 0; skip < 2000; skip += 100) {
    const page = await api<{ items: RzSubscription[] }>("GET", `/subscriptions?count=100&skip=${skip}`);
    all.push(...page.items);
    if (page.items.length < 100) break;
  }
  return all;
}

export function createPlan(currency: string, amountMinor: number, label: string) {
  return api<RzPlan>("POST", "/plans", {
    period: "weekly",
    interval: 1,
    item: { name: `StrongM8 weekly coaching (${currency})`, amount: amountMinor, currency, description: label },
    notes: { app: "strongm8", effective: label },
  });
}

export function createSubscription(opts: { planId: string; startAt?: number; clientId: string; purpose: string; email?: string | null }) {
  return api<RzSubscription>("POST", "/subscriptions", {
    plan_id: opts.planId,
    total_count: 520, // weekly for ten years; cancelled when coaching ends
    customer_notify: 1,
    quantity: 1,
    ...(opts.startAt ? { start_at: opts.startAt } : {}),
    notes: { client_id: opts.clientId, purpose: opts.purpose, ...(opts.email ? { email: opts.email } : {}) },
  });
}

/** Card subscriptions only: Razorpay refuses this for UPI Autopay and eMandate. */
export function changePlanAtCycleEnd(subscriptionId: string, planId: string) {
  return api<RzSubscription>("PATCH", `/subscriptions/${subscriptionId}`, { plan_id: planId, schedule_change_at: "cycle_end", customer_notify: 1 });
}

// Pause / resume take effect straight away (Razorpay offers no "at cycle end").
// Only an active subscription can be paused, and only a paused one resumed.
export function pauseSubscription(subscriptionId: string) {
  return api<RzSubscription>("POST", `/subscriptions/${subscriptionId}/pause`, { pause_at: "now" });
}
export function resumeSubscription(subscriptionId: string) {
  return api<RzSubscription>("POST", `/subscriptions/${subscriptionId}/resume`, { resume_at: "now" });
}

export function cancelSubscription(subscriptionId: string, atCycleEnd: boolean) {
  return api<RzSubscription>("POST", `/subscriptions/${subscriptionId}/cancel`, { cancel_at_cycle_end: atCycleEnd ? 1 : 0 });
}

/** Webhook check: HMAC-SHA256 of the raw body with the webhook secret. */
export function validWebhook(rawBody: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

// One-time payments (the onboarding fee): an order, paid through Checkout.
export type RzOrder = { id: string; amount: number; currency: string; status: string; notes: Record<string, string> | [] };
export function createOrder(opts: { amountMinor: number; currency: string; receipt: string; notes: Record<string, string> }) {
  return api<RzOrder>("POST", "/orders", { amount: opts.amountMinor, currency: opts.currency, receipt: opts.receipt.slice(0, 40), notes: opts.notes });
}
export const getOrder = (id: string) => api<RzOrder>("GET", `/orders/${id}`);
export const getPayment = (id: string) => api<RzPayment>("GET", `/payments/${id}`);

/** Order checkout success check: HMAC-SHA256 of "order_id|payment_id" with the key secret. */
export function validOrderCheckout(orderId: string, paymentId: string, signature: string) {
  const { secret } = keys();
  const expected = createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Checkout success check: HMAC-SHA256 of "payment_id|subscription_id" with the key secret. */
export function validCheckout(paymentId: string, subscriptionId: string, signature: string) {
  const { secret } = keys();
  const expected = createHmac("sha256", secret).update(`${paymentId}|${subscriptionId}`).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Billing dates are shown as the date in India, where the business and Razorpay are.
export const toDate = (unix: number | null | undefined) =>
  unix ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(unix * 1000)) : null;
export const toIso = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toISOString() : null);
