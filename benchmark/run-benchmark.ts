/**
 * Benchmark runner — passe 1 (N samples per config).
 *
 * For each config (model × reasoning-level) × image × sample, runs 2 tasks:
 *   S1  — perception/compliance analysis (Section 1 stepped JSON)
 *   S2A — 160x600 editing-prompt generation (text-only judging later)
 *
 * Resumable: one JSON checkpoint per (config, image, sample) under results/pass1/.
 * A cell is skipped if its file already has all requested tasks filled.
 *
 *   npx tsx benchmark/run-benchmark.ts --samples 5
 *   npx tsx benchmark/run-benchmark.ts --smoke              # 1 config × 1 image × 1 sample
 *   npx tsx benchmark/run-benchmark.ts --tasks s1,s2a       # skip renders
 *   npx tsx benchmark/run-benchmark.ts --configs google/gemini-3.5-flash__high
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import pLimit from "p-limit";
import { chatVision, extractJson, PRICE_PER_M } from "./lib/bench-client";
import { buildSection1Prompt } from "./lib/section1";

const ROOT = path.resolve(__dirname, "..");
const RESULTS = path.join(__dirname, "results", "pass1");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const has = (f: string) => process.argv.includes(f);

const SMOKE = has("--smoke");
const SAMPLES = SMOKE ? 1 : Number(arg("--samples") ?? 5);
const TASKS = (arg("--tasks") ?? "s1,s2a").split(",").map((s) => s.trim());
const CONFIG_FILTER = arg("--configs")?.split(",").map((s) => s.trim());
const IMAGE_FILTER = arg("--images")?.split(",").map((s) => s.trim());
const CONCURRENCY = Number(arg("--concurrency") ?? 4);

const safe = (id: string) => id.replace(/[^\w.-]+/g, "_");

// ── build config list from the probe matrix ────────────────────────────────
type Config = { id: string; model: string; level: string };
function loadConfigs(): Config[] {
  const probe = JSON.parse(fs.readFileSync(path.join(__dirname, "results", "probe-matrix.json"), "utf8"));
  const configs: Config[] = [];
  for (const [model, d] of Object.entries<any>(probe.models)) {
    for (const level of d.recommended_levels as string[]) {
      configs.push({ id: `${model}__${level}`, model, level });
    }
  }
  return CONFIG_FILTER ? configs.filter((c) => CONFIG_FILTER.includes(c.id) || CONFIG_FILTER.includes(c.model)) : configs;
}

// ── generator prompts (filled placeholders, mirrors openrouter.ts) ──────────
function loadGenerator(relPath: string, sizeKey: string, ratio: string): string {
  const raw = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  return raw.replace(/\{\{SIZE_KEY\}\}/g, sizeKey).replace(/\{\{GEMINI_RATIO\}\}/g, ratio);
}

async function toB64(buf: Buffer, max = 1024): Promise<string> {
  return (await sharp(buf).resize(max, max, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString("base64");
}

type CellResult = {
  config: string; model: string; level: string; image: string; sample: number;
  s1?: any; s2a?: any; s2b?: any; updated_at: string;
};

function cellPath(cfgId: string, image: string, sample: number): string {
  return path.join(RESULTS, safe(cfgId), `${image.replace(/\.[a-z]+$/i, "")}__s${sample}.json`);
}
function loadCell(p: string): CellResult | null {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; }
}
function saveCell(p: string, cell: CellResult) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  cell.updated_at = new Date().toISOString();
  fs.writeFileSync(p, JSON.stringify(cell, null, 2), "utf8");
}

// ── the three tasks ─────────────────────────────────────────────────────────
async function runS1(cfg: Config, img: any, inputB64: string) {
  const w = img.canvas?.width ?? 1080, h = img.canvas?.height ?? 1080;
  const r = await chatVision({
    model: cfg.model, level: cfg.level,
    system: buildSection1Prompt(w, h),
    user: `Analyze this ${w}×${h} ad image. Work through every step and output the single JSON object.`,
    imageB64: inputB64, maxTokens: 8000, label: `${cfg.id}/${img.file}/s1`,
  });
  return { ok: r.ok, error: r.error, latency_ms: r.latency_ms, cost_usd: r.cost_usd, reasoning_tokens: r.reasoning_tokens, input_tokens: r.input_tokens, output_tokens: r.output_tokens, parsed: r.ok ? extractJson(r.text) : null, raw: r.ok ? r.text.slice(0, 6000) : "" };
}

async function runS2A(cfg: Config, img: any, inputB64: string, gen160: string) {
  const r = await chatVision({
    model: cfg.model, level: cfg.level,
    system: gen160,
    user: `Analyze this source ad image and write the bespoke editing prompt for the 160x600 banner.`,
    imageB64: inputB64, maxTokens: 4000, label: `${cfg.id}/${img.file}/s2a`,
  });
  return { ok: r.ok, error: r.error, latency_ms: r.latency_ms, cost_usd: r.cost_usd, reasoning_tokens: r.reasoning_tokens, prompt: r.ok ? r.text.trim() : "" };
}


// ── main ─────────────────────────────────────────────────────────────────────
(async () => {
  fs.mkdirSync(RESULTS, { recursive: true });
  const truth = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "truth.json"), "utf8"));
  const dims = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "canvas-dims.json"), "utf8"));
  for (const im of truth.images) im.canvas = dims[im.file];

  let configs = loadConfigs();
  let images = truth.images as any[];
  if (IMAGE_FILTER) images = images.filter((i) => IMAGE_FILTER.includes(i.file) || IMAGE_FILTER.includes(i.file.replace(/\.[a-z]+$/i, "")));
  if (SMOKE) { configs = configs.slice(0, 1); images = images.slice(4, 5); } // 1 config, image 5.png

  const gen160 = loadGenerator("prompts/agent/prompt-generator-160x600.md", "160x600", "1:4");

  const cells: Array<{ cfg: Config; img: any; sample: number }> = [];
  for (const cfg of configs) for (const img of images) for (let s = 1; s <= SAMPLES; s++) cells.push({ cfg, img, sample: s });

  console.log(`configs=${configs.length} images=${images.length} samples=${SAMPLES} tasks=${TASKS.join(",")} → ${cells.length} cells`);
  console.log(`concurrency=${CONCURRENCY}${SMOKE ? "  [SMOKE]" : ""}\n`);

  let done = 0, totalCost = 0, failures = 0;
  const limit = pLimit(CONCURRENCY);
  const t0 = Date.now();

  await Promise.all(cells.map(({ cfg, img, sample }) => limit(async () => {
    const p = cellPath(cfg.id, img.file, sample);
    const existing = loadCell(p) ?? { config: cfg.id, model: cfg.model, level: cfg.level, image: img.file, sample, updated_at: "" };
    // Re-attempt a task if it's missing OR previously failed (ok:false) — so a
    // credit-exhaustion blip that slipped past the in-call retries self-heals on resume.
    const need = TASKS.filter((t) => { const v = existing[t as "s1" | "s2a" | "s2b"]; return !v || v.ok === false; });
    if (need.length === 0) { done++; return; }

    const masterBuf = fs.readFileSync(path.join(ROOT, "inputs", img.file));
    const inputB64 = await toB64(masterBuf, 1024);
    const tag = `${cfg.id}/${img.file}/s${sample}`;

    try {
      if (need.includes("s1")) { existing.s1 = await runS1(cfg, img, inputB64); totalCost += existing.s1.cost_usd ?? 0; saveCell(p, existing); }
      if (need.includes("s2a")) { existing.s2a = await runS2A(cfg, img, inputB64, gen160); totalCost += existing.s2a.cost_usd ?? 0; saveCell(p, existing); }
      if (existing.s1 && !existing.s1.ok) failures++;
    } catch (e) {
      failures++;
      existing.error = (e as Error).message;
      saveCell(p, existing);
    }
    done++;
    if (done % 10 === 0 || SMOKE) {
      const el = (Date.now() - t0) / 1000;
      console.log(`  ${done}/${cells.length} cells · ~$${totalCost.toFixed(2)} · ${failures} fail · ${el.toFixed(0)}s · last: ${tag}`);
    }
  })));

  console.log(`\nDONE: ${done} cells · ~$${totalCost.toFixed(2)} spent (LLM+render est) · ${failures} failures · ${((Date.now() - t0) / 1000 / 60).toFixed(1)} min`);
  console.log(`checkpoints → ${path.relative(ROOT, RESULTS)}`);
})();
