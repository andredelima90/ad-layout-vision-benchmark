/**
 * Decision-quality task (Prompt · Decisão).
 *
 * Measures whether a vision model, reading the PRECOMPOSED 1080x1920 Stories
 * image + the production Stories precompose prompt, correctly DECIDES which text
 * blocks (H1/H2/CTA) became undersized on the tall canvas and must be enlarged —
 * without over-enlarging blocks that are already fine. This is judgment, not
 * format-adherence (that's Prompt · Adesão / the checklist).
 *
 * The Stories prompt forces a machine-readable verdict on the CLASSIFICATION line
 * ("TYPO: H1 undersized, H2 ok, CTA undersized"), so the decision is parsed from
 * text — no render, no LLM judge. Precompose is deterministic (Sharp/canvas),
 * run once per image.
 *
 *   npx tsx benchmark/run-decision.ts
 *   npx tsx benchmark/run-decision.ts --configs anthropic/claude-fable-5__default
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { chatVision } from "./lib/bench-client";
import { precomposeStory } from "../src/lib/precompose";
import { parseMeasureFlex, parseTypoFlex, toMeasureLine, toTypoLine } from "./lib/parse-decision";

const arg = (f: string) => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : undefined; };
const CONFIG_FILTER = arg("--configs")?.split(",").map((s) => s.trim());
const IMAGE_FILTER = arg("--images")?.split(",").map((s) => s.trim());
const PROMPT_FILE = arg("--prompt") ?? "prompts/agent_gpt/prompt-generator-1080x1920_Stories.precompose.md";
const OUT_DIR = arg("--out") ?? "decision";

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(__dirname, "results", OUT_DIR);
const TOP_FRAC = 0.2; // production PRECOMPOSE_TOP_FRAC (run.ts)
const W = 1080, H = 1920;
const SAMPLES = Number(arg("--samples") ?? 5);
const CONCURRENCY = Number(arg("--concurrency") ?? 6);

const SYSTEM = fs.readFileSync(path.join(ROOT, PROMPT_FILE), "utf8");
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "decision-truth.json"), "utf8"));
const IMAGES = IMAGE_FILTER
  ? truth.images.filter((i: any) => IMAGE_FILTER.includes(i.file) || IMAGE_FILTER.includes(i.file.replace(/\.[a-z]+$/i, "")))
  : truth.images;

// The pre-#7-fix decision set (kept for reference). After the fix reordered the ranking,
// the model set is chosen EXPLICITLY via --configs, never a silent default — pass 0 configs
// (no --configs) and the run is a deliberate no-op.
const DECISION_SET_REF = [
  "anthropic/claude-opus-4.7__default",
  "anthropic/claude-opus-4.8__default",
  "anthropic/claude-opus-4.8__high",
  "anthropic/claude-fable-5__default",
  "google/gemini-3.5-flash__high",
  "google/gemini-3-flash-preview__high",
  "qwen/qwen3.7-plus__default",
];
const CONFIGS = CONFIG_FILTER ?? [];

const safe = (s: string) => s.replace(/[^a-z0-9._-]/gi, "_");

async function main() {
  if (!CONFIGS.length) {
    console.log("Select configurations with --configs model__level");
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });

  // Precompose each of the 8 stories once → base64.
  console.log("Preparing images at 1080x1920 (topFrac=0.2)…");
  const imgB64: Record<string, string> = {};
  for (const im of IMAGES) {
    const master = fs.readFileSync(path.join(ROOT, "inputs", im.file));
    const padded = await precomposeStory(master, W, H, Math.round(H * TOP_FRAC));
    imgB64[im.file] = padded.toString("base64");
  }

  const cells: Array<{ config: string; model: string; level: string; image: string; sample: number }> = [];
  for (const config of CONFIGS) {
    const [model, level] = config.split("__");
    for (const im of IMAGES) for (let s = 1; s <= SAMPLES; s++) cells.push({ config, model, level, image: im.file, sample: s });
  }
  console.log(`configs=${CONFIGS.length} imagens=${IMAGES.length} N=${SAMPLES} → ${cells.length} requests`);

  let done = 0, cost = 0, fail = 0;
  const t0 = Date.now();
  let idx = 0;
  async function worker() {
    while (idx < cells.length) {
      const c = cells[idx++];
      const cellPath = path.join(OUT, safe(c.config), `${c.image.replace(/\.[a-z]+$/i, "")}__s${c.sample}.json`);
      const prev = (() => { try { return JSON.parse(fs.readFileSync(cellPath, "utf8")); } catch { return null; } })();
      if (prev && prev.ok) { done++; continue; } // resume

      const r = await chatVision({
        model: c.model, level: c.level,
        system: SYSTEM,
        user: `This is a precomposed 1080x1920 (9:16) story: the square ad sits in the middle, TOP and BOTTOM are placeholder dead zones. Produce the single editing prompt now, following the required output shape (CLASSIFICATION with the mandatory TYPO: line, then the sections).`,
        imageB64: imgB64[c.image], imageMime: "image/png", maxTokens: 4000,
        label: `dec/${c.config}/${c.image}/s${c.sample}`,
      });
      // Canonicalise from JSON (v2) or free-text (v1) so every downstream text parser works.
      const typo = r.ok ? toTypoLine(parseTypoFlex(r.text)) : "";
      const measure = r.ok ? toMeasureLine(parseMeasureFlex(r.text)) : "";
      const rec = {
        config: c.config, model: c.model, level: c.level, image: c.image, sample: c.sample,
        ok: r.ok, error: r.error, typo, measure, raw: r.ok ? r.text.slice(0, 6000) : "",
        latency_ms: r.latency_ms, cost_usd: r.cost_usd, reasoning_tokens: r.reasoning_tokens,
        updated_at: new Date().toISOString(),
      };
      fs.mkdirSync(path.dirname(cellPath), { recursive: true });
      fs.writeFileSync(cellPath, JSON.stringify(rec, null, 2));
      cost += r.cost_usd; done++; if (!r.ok) fail++;
      if (done % 10 === 0 || !r.ok) console.log(`  ${done}/${cells.length} · ~$${cost.toFixed(2)} · ${fail} fail · ${Math.round((Date.now() - t0) / 1000)}s · ${c.config.split("/")[1]}/${c.image}${r.ok ? " · " + typo : " · FAIL " + (r.error || "").slice(0, 50)}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`DONE · ${done} cells · ~$${cost.toFixed(2)} · ${fail} fail · ${Math.round((Date.now() - t0) / 1000)}s → ${OUT}`);
}
main();
