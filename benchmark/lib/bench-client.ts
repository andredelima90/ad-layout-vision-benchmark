/**
 * OpenRouter /chat/completions client for the benchmark.
 *
 * The benchmark runs on /chat/completions (not the production /responses) because
 * that is OpenRouter's reasoning-uniform endpoint (see PLANO §3.1). Reasoning level
 * is applied per config; "none"/"default" omit the reasoning field.
 */
import "dotenv/config";

const BASE = "https://openrouter.ai/api/v1";

// USD per 1M tokens (in/out) — mirrors probe-reasoning.ts pricing table.
export const PRICE_PER_M: Record<string, { in: number; out: number }> = {
  "anthropic/claude-fable-5": { in: 10, out: 50 },
  "anthropic/claude-opus-4.7": { in: 5, out: 25 },
  "anthropic/claude-opus-4.8": { in: 5, out: 25 },
  "openai/gpt-5.5": { in: 5, out: 30 },
  "openai/gpt-5.6-luna": { in: 1, out: 6 },
  "openai/gpt-5.6-luna-pro": { in: 1, out: 6 },
  "openai/gpt-5.6-terra": { in: 2.5, out: 15 },
  "openai/gpt-5.6-terra-pro": { in: 2.5, out: 15 },
  "openai/gpt-5.6-sol": { in: 5, out: 30 },
  "openai/gpt-5.6-sol-pro": { in: 5, out: 30 },
  "google/gemini-3.1-pro-preview": { in: 2, out: 12 },
  "google/gemini-3.5-flash": { in: 1.5, out: 9 },
  "google/gemini-3-flash-preview": { in: 0.3, out: 2.5 },
  "x-ai/grok-4.5": { in: 2.0, out: 6.0 },
  "minimax/minimax-m3": { in: 0.3, out: 1.2 },
  "moonshotai/kimi-k2.6": { in: 0.66, out: 3.41 },
  "moonshotai/kimi-k3": { in: 3, out: 15 },
  "anthropic/claude-sonnet-5": { in: 2, out: 10 },
  "qwen/qwen3.7-plus": { in: 0.32, out: 1.28 },
  // Adendo 27/07: modelos lançados após o fechamento do estudo (18/07).
  "anthropic/claude-opus-5": { in: 5, out: 25 },
  "google/gemini-3.6-flash": { in: 1.5, out: 7.5 },
};

export type ChatResult = {
  ok: boolean;
  status: number;
  text: string;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  latency_ms: number;
  cost_usd: number;
  error?: string;
};

function key(): string {
  const k = process.env.OPENROUTER_API_KEY;
  if (!k) throw new Error("OPENROUTER_API_KEY not set");
  return k;
}

/**
 * One chat/completions call with an image. `level` is a reasoning effort
 * ("minimal"|"low"|"medium"|"high") or "none"/"default" to omit reasoning.
 * Retries on 429/5xx with backoff.
 */
export async function chatVision(opts: {
  model: string;
  level: string;
  system: string;
  user: string;
  imageB64: string;
  imageMime?: string;
  maxTokens?: number;
  label?: string;
}): Promise<ChatResult> {
  const { model, level, system, user, imageB64 } = opts;
  const mime = opts.imageMime ?? "image/jpeg";
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: system },
      {
        role: "user",
        content: [
          { type: "text", text: user },
          { type: "image_url", image_url: { url: `data:${mime};base64,${imageB64}` } },
        ],
      },
    ],
    max_tokens: opts.maxTokens ?? 8000,
    stream: false,
  };
  if (level !== "none" && level !== "default") body.reasoning = { effort: level };

  // Long backoff spans ~4 min so a 402 (credits exhausted) rides out the
  // OpenRouter auto-recharge (1–3 min). Early attempts stay short for ordinary
  // transient 429/5xx.
  const MAX_ATTEMPTS = 7;
  const backoff = [3000, 8000, 20000, 45000, 90000, 90000];
  let last: ChatResult | null = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const t0 = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 180_000);
      const res = await fetch(`${BASE}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key()}`,
          "Content-Type": "application/json",
          "X-Title": "Ad Image Pipeline - Model Benchmark",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      // NOTE: fetch resolves at response HEADERS. OpenRouter sends headers early and
      // streams the body while the provider generates, so latency MUST be measured
      // after the body is fully read (the timer therefore also stays armed until then).
      // Pass-1 cells recorded header-time here — 4–6× under the real response time.

      if (!res.ok) {
        const errText = (await res.text()).slice(0, 300);
        clearTimeout(timer);
        const latency_ms = Date.now() - t0;
        last = { ok: false, status: res.status, text: "", input_tokens: 0, output_tokens: 0, reasoning_tokens: 0, latency_ms, cost_usd: 0, error: errText };
        // Retryable: 402 (credits — wait for auto-recharge), 408, 429, 5xx, and credit-worded errors.
        const isCredit = res.status === 402 || /credit|insufficient|balance|quota/i.test(errText);
        const retryable = isCredit || res.status === 408 || res.status === 429 || res.status >= 500;
        if (!retryable) return last; // hard client error (400/401/403/404/422)
        if (isCredit) console.warn(`[${opts.label ?? model}] 402/credits — waiting for credits (attempt ${attempt}/${MAX_ATTEMPTS})`);
        await new Promise((r) => setTimeout(r, backoff[attempt - 1] ?? 90000));
        continue;
      }

      const json: any = await res.json();
      clearTimeout(timer);
      const latency_ms = Date.now() - t0; // body complete = real response time
      const msg = json.choices?.[0]?.message ?? {};
      const text = typeof msg.content === "string" ? msg.content : Array.isArray(msg.content) ? msg.content.map((c: any) => c.text ?? "").join("") : "";
      const usage = json.usage ?? {};
      const input_tokens = usage.prompt_tokens ?? 0;
      const output_tokens = usage.completion_tokens ?? 0;
      const reasoning_tokens = usage.completion_tokens_details?.reasoning_tokens ?? 0;
      const p = PRICE_PER_M[model];
      const cost_usd = p ? (input_tokens * p.in + output_tokens * p.out) / 1_000_000 : 0;

      if (!text.trim()) {
        last = { ok: false, status: res.status, text: "", input_tokens, output_tokens, reasoning_tokens, latency_ms, cost_usd, error: "empty content" };
        await new Promise((r) => setTimeout(r, backoff[attempt - 1] ?? 8000));
        continue;
      }
      return { ok: true, status: res.status, text, input_tokens, output_tokens, reasoning_tokens, latency_ms, cost_usd };
    } catch (err) {
      last = { ok: false, status: 0, text: "", input_tokens: 0, output_tokens: 0, reasoning_tokens: 0, latency_ms: Date.now() - t0, cost_usd: 0, error: (err as Error).message };
      await new Promise((r) => setTimeout(r, backoff[attempt - 1] ?? 8000));
    }
  }
  return last!;
}

/** Extract the first balanced JSON object from a model's text output. Tolerates ```json fences and prose. */
export function extractJson(text: string): any | null {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else {
      if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}") { depth--; if (depth === 0) { try { return JSON.parse(t.slice(start, i + 1)); } catch { return null; } } }
    }
  }
  return null;
}
