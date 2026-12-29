/**
 * Latency calibration mini-run.
 *
 * Pass-1 cells recorded time-to-headers (fetch resolves at headers; OpenRouter
 * streams the body while the provider generates) — 4–6× below real response
 * time. This script re-measures TRUE response time (request → full body, via the
 * fixed bench-client) for every config in the matrix, on a small fixed sample:
 *
 *   27 configs × 6 images × 4 samples, S1 only  (~648 calls) — big enough for P90/P95
 *   (feedback #15: 6 calls/config was too few for the tail; now 24/config).
 *
 * Output: results/latency-calibration.json → consumed by build-report.ts for the
 * quality × speed chart. Reports mean + median + P90 + P95 (the tail is what compounds
 * ×23 per master). scores.json latencyAvgMs stays untouched (TTFB, legacy).
 *
 *   npx tsx benchmark/calibrate-latency.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { chatVision } from "./lib/bench-client";
import { buildSection1Prompt } from "./lib/section1";

const ROOT = path.resolve(__dirname, "..");
const RESULTS = path.join(__dirname, "results");
// --models a,b → calibrate only these models/configs; results MERGE into the existing
// latency-calibration.json (other configs' data preserved). No flag = full matrix.
const MODEL_FILTER = (() => { const i = process.argv.indexOf("--models"); return i >= 0 ? process.argv[i + 1].split(",").map((s) => s.trim()) : undefined; })();
// Spread of difficulty + response length (short → long output): simple / long-PT / text-only
// / labeled-grid / dense-casino / 14-tile-frame.
const IMAGES = ["1.jpeg", "4.png", "9.jpg", "13.jpg", "15.jpg", "18.png"];
const SAMPLES = 4;
const CONCURRENCY = 6;
const pctl = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

type Cell = { config: string; image: string; sample: number; ok: boolean; latency_ms: number; output_tokens: number; reasoning_tokens: number; cost_usd: number; error?: string };

async function main() {
  const probe = JSON.parse(fs.readFileSync(path.join(RESULTS, "probe-matrix.json"), "utf8"));
  const configs = Object.entries<any>(probe.models).flatMap(([model, d]) =>
    (d.recommended_levels as string[]).map((level) => ({ id: `${model}__${level}`, model, level })))
    .filter((c) => !MODEL_FILTER || MODEL_FILTER.includes(c.model) || MODEL_FILTER.includes(c.id));

  // pre-encode images once
  const imgs: Record<string, { b64: string; w: number; h: number }> = {};
  for (const f of IMAGES) {
    const buf = fs.readFileSync(path.join(ROOT, "inputs", f));
    const meta = await sharp(buf).metadata();
    const b64 = (await sharp(buf).resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString("base64");
    imgs[f] = { b64, w: meta.width ?? 1080, h: meta.height ?? 1080 };
  }

  const cells: Array<{ cfg: (typeof configs)[0]; img: string; sample: number }> = [];
  for (const cfg of configs) for (const img of IMAGES) for (let s = 1; s <= SAMPLES; s++) cells.push({ cfg, img, sample: s });
  console.log(`configs=${configs.length} → ${cells.length} requests S1 (corpo-completo)`);

  const out: Cell[] = [];
  let done = 0, cost = 0;
  const t0 = Date.now();
  let idx = 0;
  async function worker() {
    while (idx < cells.length) {
      const c = cells[idx++];
      const im = imgs[c.img];
      const r = await chatVision({
        model: c.cfg.model, level: c.cfg.level,
        system: buildSection1Prompt(im.w, im.h),
        user: `Analyze this ${im.w}×${im.h} ad image. Work through every step and output the single JSON object.`,
        imageB64: im.b64, maxTokens: 8000, label: `cal/${c.cfg.id}/${c.img}/s${c.sample}`,
      });
      out.push({ config: c.cfg.id, image: c.img, sample: c.sample, ok: r.ok, latency_ms: r.latency_ms, output_tokens: r.output_tokens, reasoning_tokens: r.reasoning_tokens, cost_usd: r.cost_usd, error: r.error });
      cost += r.cost_usd; done++;
      if (done % 10 === 0) console.log(`  ${done}/${cells.length} · ~$${cost.toFixed(2)} · ${Math.round((Date.now() - t0) / 1000)}s`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  // aggregate per config
  const byConfig: Record<string, { n: number; ok: number; latencyMeanMs: number; latencyP50Ms: number; latencyP90Ms: number; latencyP95Ms: number; latencyMinMs: number; latencyMaxMs: number; outMean: number; rtMean: number }> = {};
  for (const cfg of configs) {
    const rows = out.filter((c) => c.config === cfg.id && c.ok);
    if (!rows.length) { byConfig[cfg.id] = { n: 0, ok: 0, latencyMeanMs: 0, latencyP50Ms: 0, latencyP90Ms: 0, latencyP95Ms: 0, latencyMinMs: 0, latencyMaxMs: 0, outMean: 0, rtMean: 0 }; continue; }
    const lats = rows.map((r) => r.latency_ms);
    byConfig[cfg.id] = {
      n: out.filter((c) => c.config === cfg.id).length, ok: rows.length,
      latencyMeanMs: lats.reduce((a, b) => a + b, 0) / lats.length,
      latencyP50Ms: pctl(lats, 50), latencyP90Ms: pctl(lats, 90), latencyP95Ms: pctl(lats, 95),
      latencyMinMs: Math.min(...lats), latencyMaxMs: Math.max(...lats),
      outMean: rows.reduce((a, r) => a + r.output_tokens, 0) / rows.length,
      rtMean: rows.reduce((a, r) => a + r.reasoning_tokens, 0) / rows.length,
    };
  }
  // Merge with any existing calibration so a filtered run never wipes other configs' data.
  let prev: any = null;
  try { prev = JSON.parse(fs.readFileSync(path.join(RESULTS, "latency-calibration.json"), "utf8")); } catch { /* first run */ }
  const ranIds = new Set(configs.map((c) => c.id));
  const mergedBy = { ...(prev?.byConfig ?? {}), ...byConfig };
  const mergedCells = [...(prev?.cells ?? []).filter((c: any) => !ranIds.has(c.config)), ...out];
  const payload = { method: "S1 real response time (request → full body), fixed bench-client", images: IMAGES, samples: SAMPLES, measured_at: new Date().toISOString(), total_cost_usd: (prev?.total_cost_usd ?? 0) + cost, byConfig: mergedBy, cells: mergedCells };
  fs.writeFileSync(path.join(RESULTS, "latency-calibration.json"), JSON.stringify(payload, null, 2));
  console.log(`DONE · ${done} requests · ~$${cost.toFixed(2)} · ${Math.round((Date.now() - t0) / 1000)}s → results/latency-calibration.json`);
  for (const [id, v] of Object.entries(byConfig).sort((a, b) => a[1].latencyP95Ms - b[1].latencyP95Ms)) {
    console.log(`  P50 ${(v.latencyP50Ms / 1000).toFixed(1).padStart(5)}s  P90 ${(v.latencyP90Ms / 1000).toFixed(1).padStart(5)}s  P95 ${(v.latencyP95Ms / 1000).toFixed(1).padStart(5)}s  ${id}  (ok ${v.ok}/${v.n})`);
  }
}
main();
