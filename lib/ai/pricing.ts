// Claude prices in US$ per million tokens (Anthropic API, Dec 2026). Batches
// cost half. Used to show what the AI costs each month (Ask AI page).

type Price = { input: number; output: number; cacheWrite: number; cacheRead: number };

const PRICES: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
};

type Usage = { input_tokens?: number | null; output_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null; batch?: boolean };

/** What one request cost. Unknown models are priced as Opus, the dearest we use. */
export function costFor(model: string | null | undefined, u: Usage | null | undefined) {
  if (!u) return 0;
  const key = Object.keys(PRICES).find((k) => model?.startsWith(k)) ?? "claude-opus-5-5";
  const p = PRICES[key];
  const usd = ((u.input_tokens ?? 0) * p.input + (u.output_tokens ?? 0) * p.output + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite + (u.cache_read_input_tokens ?? 0) * p.cacheRead) / 1e6;
  return u.batch ? usd / 2 : usd;
}
