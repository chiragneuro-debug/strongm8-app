import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Admin } from "@/lib/supabase/admin";
import { costFor } from "./pricing";

// One place that talks to Claude. Drafts come back as JSON matching a schema
// (structured outputs), so the app never has to guess at free text.

export const AI_MODEL = "claude-opus-5-5";
/** Half Opus's price: for drafts that mostly restate data (notes, phase reviews, call prep). */
export const AI_MODEL_LIGHT = "claude-sonnet-5-5";
/** For reading values off a photo or PDF: about 40× cheaper than Opus. */
export const AI_MODEL_FILES = "claude-haiku-5-5";

export class AiNotConfigured extends Error {
  constructor() {
    super("The AI assistant isn't set up yet: add ANTHROPIC_API_KEY in Vercel.");
  }
}

export const aiConfigured = () => !!process.env.ANTHROPIC_API_KEY?.trim();

let client: Anthropic | null = null;
export function getClient() {
  if (!aiConfigured()) throw new AiNotConfigured();
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY!.trim(), maxRetries: 2 });
  return client;
}

export type JsonSchema = { [k: string]: unknown };

export type JsonRequest = {
  system: string;
  context: string;
  task: string;
  schema: JsonSchema;
  effort?: "low" | "medium" | "high" | "xhigh";
  maxTokens?: number;
  model?: string;
};
export type JsonResult<T> = { data: T; usage: Record<string, unknown>; model: string };

/** The request body, shared by direct runs and batches. */
function jsonParams(o: JsonRequest) {
  return {
    model: o.model ?? AI_MODEL,
    max_tokens: o.maxTokens ?? 32000,
    thinking: { type: "adaptive" as const },
    output_config: { effort: o.effort ?? "high", format: { type: "json_schema" as const, schema: o.schema } },
    system: [{ type: "text" as const, text: o.system, cache_control: { type: "ephemeral" as const } }],
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: `<client_data>\n${o.context}\n</client_data>` },
          { type: "text" as const, text: o.task },
        ],
      },
    ],
  };
}

function readJson<T>(msg: { stop_reason: string | null; content: { type: string; text?: string }[] }): T {
  if (msg.stop_reason === "refusal") throw new Error("Claude declined to draft this. Try again, or write it yourself.");
  if (msg.stop_reason === "max_tokens") throw new Error("The draft was too long and got cut off. Try again.");
  const text = msg.content.map((b) => (b.type === "text" ? b.text ?? "" : "")).join("");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Claude's answer couldn't be read. Try again.");
  }
}

/**
 * Runs one request now and returns the parsed JSON. `system` is the stable
 * rules text (cached); `context` is this client's data; `task` says what to draft.
 */
export async function runJson<T>(opts: JsonRequest): Promise<JsonResult<T>> {
  const stream = getClient().beta.messages.stream({
    ...jsonParams(opts),
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });
  const msg = await stream.finalMessage();
  return { data: readJson<T>(msg), usage: msg.usage as unknown as Record<string, unknown>, model: msg.model };
}

// ---------------------------------------------------------------------------
// Batches: automatic drafts nobody is waiting on go through Anthropic's batch
// queue at half price. Most finish within minutes, all within 24 hours; the
// app collects them every 15 minutes (lib/ai/batch.ts).
// ---------------------------------------------------------------------------

/** Queues one request; returns the batch id. */
export async function submitBatchJson(customId: string, opts: JsonRequest) {
  const b = await getClient().messages.batches.create({ requests: [{ custom_id: customId, params: jsonParams(opts) }] });
  return b.id;
}

export type BatchOutcome<T> = { state: "pending" } | { state: "done"; result: JsonResult<T> } | { state: "failed"; error: string };

/** A queued request's result, once its batch has ended. */
export async function batchOutcome<T>(batchId: string): Promise<BatchOutcome<T>> {
  const client = getClient();
  const b = await client.messages.batches.retrieve(batchId);
  if (b.processing_status !== "ended") return { state: "pending" };
  for await (const r of await client.messages.batches.results(batchId)) {
    if (r.result.type !== "succeeded") return { state: "failed", error: r.result.type === "errored" ? `Batch request failed: ${JSON.stringify(r.result.error).slice(0, 300)}` : `Batch request ${r.result.type}.` };
    const msg = r.result.message;
    try {
      return { state: "done", result: { data: readJson<T>(msg), usage: msg.usage as unknown as Record<string, unknown>, model: msg.model } };
    } catch (e) {
      return { state: "failed", error: e instanceof Error ? e.message : String(e) };
    }
  }
  return { state: "failed", error: "The batch came back empty." };
}

export async function cancelBatch(batchId: string) {
  await getClient().messages.batches.cancel(batchId).catch(() => null);
}

/** Reads one photo or PDF (a lab report, a workout screenshot) into JSON. */
export async function readFileJson<T>(opts: { system: string; file: { mime: string; base64: string }; task: string; schema: JsonSchema; /** where to record the cost (Ask AI page's monthly total) */ log?: { admin: Admin; what: string } }) {
  const isPdf = opts.file.mime === "application/pdf";
  const media = isPdf
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: opts.file.base64 } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: opts.file.mime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: opts.file.base64 } };
  const stream = getClient().beta.messages.stream({
    model: AI_MODEL_FILES,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: { type: "json_schema", schema: opts.schema } },
    system: opts.system,
    messages: [{ role: "user", content: [media, { type: "text", text: opts.task }] }],
  });
  const msg = await stream.finalMessage();
  if (opts.log) {
    const usage = { ...(msg.usage as unknown as Record<string, unknown>), feature: "file_read", what: opts.log.what, model: msg.model };
    await opts.log.admin.from("coach_ai_usage").insert({ chat_id: null, usage, cost_usd: costFor(msg.model, msg.usage) }).then(() => null, () => null);
  }
  if (msg.stop_reason === "refusal") throw new Error("That file couldn't be read. Please type the values in.");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("That file couldn't be read. Please type the values in.");
  }
}

/** Builds a strict JSON schema object: every listed property required, nothing extra. */
export function obj(properties: Record<string, JsonSchema>): JsonSchema {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}
export const str = (description?: string): JsonSchema => ({ type: "string", ...(description ? { description } : {}) });
export const nullableStr = (description?: string): JsonSchema => ({ type: ["string", "null"], ...(description ? { description } : {}) });
export const nullableNum = (description?: string): JsonSchema => ({ type: ["number", "null"], ...(description ? { description } : {}) });
export const nullableInt = (description?: string): JsonSchema => ({ type: ["integer", "null"], ...(description ? { description } : {}) });
export const arr = (items: JsonSchema, description?: string): JsonSchema => ({ type: "array", items, ...(description ? { description } : {}) });
export const oneOf = (values: string[], description?: string): JsonSchema => ({ type: "string", enum: values, ...(description ? { description } : {}) });
