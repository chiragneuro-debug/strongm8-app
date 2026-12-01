import "server-only";
import Anthropic from "@anthropic-ai/sdk";

// One place that talks to Claude. Drafts come back as JSON matching a schema
// (structured outputs), so the app never has to guess at free text.

export const AI_MODEL = "claude-opus-5-5";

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

/**
 * Runs one request and returns the parsed JSON. `system` is the stable rules
 * text (cached); `context` is this client's data; `task` says what to draft.
 */
export async function runJson<T>(opts: {
  system: string;
  context: string;
  task: string;
  schema: JsonSchema;
  effort?: "low" | "medium" | "high" | "xhigh";
  maxTokens?: number;
}): Promise<{ data: T; usage: Record<string, unknown>; model: string }> {
  const stream = getClient().beta.messages.stream({
    model: AI_MODEL,
    max_tokens: opts.maxTokens ?? 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: opts.effort ?? "high", format: { type: "json_schema", schema: opts.schema } },
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: `<client_data>\n${opts.context}\n</client_data>` },
          { type: "text", text: opts.task },
        ],
      },
    ],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Claude declined to draft this. Try again, or write it yourself.");
  if (msg.stop_reason === "max_tokens") throw new Error("The draft was too long and got cut off. Try again.");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    throw new Error("Claude's answer couldn't be read. Try again.");
  }
  return { data, usage: msg.usage as unknown as Record<string, unknown>, model: msg.model };
}

/** Reads one photo or PDF (a lab report, a workout screenshot) into JSON. */
export async function readFileJson<T>(opts: { system: string; file: { mime: string; base64: string }; task: string; schema: JsonSchema }) {
  const isPdf = opts.file.mime === "application/pdf";
  const media = isPdf
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: opts.file.base64 } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: opts.file.mime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: opts.file.base64 } };
  const stream = getClient().beta.messages.stream({
    model: AI_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: { type: "json_schema", schema: opts.schema } },
    system: opts.system,
    messages: [{ role: "user", content: [media, { type: "text", text: opts.task }] }],
  });
  const msg = await stream.finalMessage();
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
export const nullableInt = (description?: string): JsonSchema => ({ type: ["integer", "null"], ...(description ? { description } : {}) });
export const arr = (items: JsonSchema, description?: string): JsonSchema => ({ type: "array", items, ...(description ? { description } : {}) });
export const oneOf = (values: string[], description?: string): JsonSchema => ({ type: "string", enum: values, ...(description ? { description } : {}) });
