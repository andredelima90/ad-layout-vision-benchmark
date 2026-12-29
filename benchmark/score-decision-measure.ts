/**
 * Scores the MEASURE-variant of the decision task (Prompt · Medir, não julgar).
 *
 * The variant prompt forces the model to (1) MEASURE each block's cap-height as %
 * of frame, (2) apply an explicit threshold (H1/H2 < 3.0%, CTA < 2.1% → UNDERSIZED),
 * (3) emit the TYPO verdict. So beyond decision accuracy, we can measure two new things:
 *
 *   • measurement accuracy — MAE of the reported cap-height vs the (converted) truth.
 *   • rule-consistency — does the model's own verdict match what ITS number + the
 *     threshold dictate? (i.e., did it obey its own measurement, or rationalise past it?)
 *
 * Compares decision accuracy head-to-head with the holistic baseline (decision-scores.json).
 *
 *   npx tsx benchmark/score-decision-measure.ts
 */
import fs from "node:fs";
import path from "node:path";

const arg = (f: string) => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : undefined; };
const DIR = path.join(__dirname, "results", arg("--dir") ?? "decision-measure");
const OUT_FILE = arg("--out") ?? "decision-measure-scores.json"; // v2: --dir decision-measure-v2 --out decision-measure-v2-scores.json
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "decision-truth.json"), "utf8"));
const srcTruth = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "truth.json"), "utf8"));
const baseline = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "results", "decision-scores.json"), "utf8")); } catch { return []; } })();
const M = 0.5625; // 1:1 line_height% → % of 9:16 frame (content 1080 of 1920, no scaling)
const THRESH = { h1: 3.0, h2: 3.0, cta: 2.1 };

const truthByFile: Record<string, any> = {}; truth.images.forEach((im: any) => (truthByFile[im.file] = im));
const srcByFile: Record<string, any> = {}; srcTruth.images.forEach((im: any) => (srcByFile[im.file] = im));
const baseByConfig: Record<string, any> = {}; baseline.forEach((r: any) => (baseByConfig[r.config] = r));

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const std = (a: number[]) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
function textMatch(a: string, b: string): boolean {
  const na = norm(a), nb = norm(b); if (!na || !nb) return false;
  const short = na.length <= nb.length ? na : nb, long = na.length <= nb.length ? nb : na;
  if (short.length >= 8 && long.includes(short.slice(0, Math.min(short.length, 24)))) return true;
  const ta = new Set(na.split(" ")), tb = new Set(nb.split(" "));
  const inter = [...ta].filter((t) => tb.has(t)).length, uni = new Set([...ta, ...tb]).size;
  return uni > 0 && inter / uni >= 0.5;
}
function parseTypo(text: string): Record<string, string> {
  const line = (text.match(/TYPO:[^\n]*/i) || [""])[0];
  const pos = ["H1", "H2", "CTA"].map((r) => ({ r, i: line.search(new RegExp(`\\b${r}\\b`, "i")) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  const out: Record<string, string> = {};
  for (let k = 0; k < pos.length; k++) { const seg = line.slice(pos[k].i, k + 1 < pos.length ? pos[k + 1].i : line.length); if (/undersized/i.test(seg)) out[pos[k].r.toLowerCase()] = "enlarge"; else if (/\bok\b|n\/?a|none|ineligible/i.test(seg)) out[pos[k].r.toLowerCase()] = "keep"; }
  return out;
}
function parseQuotes(text: string): string[] {
  const m = text.match(/##\s*TYPOGRAPHY([\s\S]*?)(?:\n##\s|\n```|$)/i);
  return m ? [...m[1].matchAll(/"([^"]{3,})"/g)].map((q) => q[1]) : [];
}
/** Parse "MEASURE: H1=2.3% H2=1.6% CTA=n/a" → {h1:2.3, h2:1.6, cta:null}. */
function parseMeasure(text: string): Record<string, number | null> {
  const line = (text.match(/MEASURE:[^\n]*/i) || [""])[0];
  const out: Record<string, number | null> = {};
  for (const role of ["H1", "H2", "CTA"]) {
    const m = line.match(new RegExp(`\\b${role}\\b\\s*=\\s*([0-9]+(?:\\.[0-9]+)?)\\s*%`, "i"));
    const na = new RegExp(`\\b${role}\\b\\s*=\\s*n/?a`, "i").test(line);
    out[role.toLowerCase()] = m ? parseFloat(m[1]) : na ? null : undefined as any;
  }
  return out;
}

const cfgAgg: Record<string, any> = {};
if (!fs.existsSync(DIR)) { console.error("sem resultados em", DIR); process.exit(1); }
for (const cd of fs.readdirSync(DIR)) {
  const dd = path.join(DIR, cd); if (!fs.statSync(dd).isDirectory()) continue;
  for (const f of fs.readdirSync(dd)) {
    if (!f.endsWith(".json")) continue;
    const cell = JSON.parse(fs.readFileSync(path.join(dd, f), "utf8"));
    const t = truthByFile[cell.image]; if (!t) continue;
    const a = (cfgAgg[cell.config] ??= { config: cell.config, n: 0, ok: 0, tp: 0, tn: 0, fp: 0, fn: 0, hTP: 0, hTN: 0, hFP: 0, hFN: 0, cTP: 0, cTN: 0, cFP: 0, cFN: 0, measErr: [] as number[], ruleTot: 0, ruleObey: 0, perImg: {} as Record<string, number[]>, cost: 0 });
    a.n++; a.cost += cell.cost_usd || 0;
    if (!cell.ok) continue; a.ok++;
    const raw = cell.raw || "";
    const typo = parseTypo(cell.typo ? cell.typo + "\n" + raw : raw);
    const quotes = parseQuotes(raw);
    const meas = parseMeasure(cell.measure ? cell.measure : raw);
    const src = srcByFile[cell.image];

    // rule-consistency: for each slot the model measured a NUMBER for, does its verdict match number<threshold?
    for (const role of ["h1", "h2", "cta"]) {
      const num = meas[role];
      if (typeof num === "number" && typo[role]) {
        a.ruleTot++;
        const ruleSays = num < (THRESH as any)[role] ? "enlarge" : "keep";
        if (ruleSays === typo[role]) a.ruleObey++;
      }
    }
    // measurement accuracy: reported vs truth cap-height (converted) for eligible blocks the model measured
    for (const b of t.blocks) {
      const num = meas[b.role];
      if (typeof num === "number") {
        const el = (src.elements || []).find((e: any) => e.role === b.role);
        if (el && el.line_height_pct != null) a.measErr.push(Math.abs(num - el.line_height_pct * M));
      }
    }
    // decision accuracy vs GT
    let correct = 0, total = 0;
    for (const b of t.blocks) {
      const byRole = typo[b.role] === "enlarge";
      const byText = quotes.some((q) => textMatch(q, b.text));
      const modelEnlarged = byRole || byText;
      const gtEnlarge = b.gt === "enlarge";
      total++; if (modelEnlarged === gtEnlarge) correct++;
      if (gtEnlarge && modelEnlarged) a.tp++; else if (gtEnlarge) a.fn++; else if (modelEnlarged) a.fp++; else a.tn++;
      if (b.kind === "h1" || b.kind === "h2") { if (gtEnlarge && modelEnlarged) a.hTP++; else if (gtEnlarge) a.hFN++; else if (modelEnlarged) a.hFP++; else a.hTN++; }
      else if (b.kind === "cta") { if (gtEnlarge && modelEnlarged) a.cTP++; else if (gtEnlarge) a.cFN++; else if (modelEnlarged) a.cFP++; else a.cTN++; }
    }
    (a.perImg[cell.image] ??= []).push(total ? correct / total : 0);
  }
}

const acc = (tp: number, tn: number, fp: number, fn: number) => { const d = tp + tn + fp + fn; return d ? (tp + tn) / d : 0; };
const rows = Object.values(cfgAgg).map((a: any) => ({
  config: a.config, n: a.n, ok: a.ok,
  overall: acc(a.tp, a.tn, a.fp, a.fn),
  headline: acc(a.hTP, a.hTN, a.hFP, a.hFN),
  cta: acc(a.cTP, a.cTN, a.cFP, a.cFN),
  overEnlarge: a.fp / Math.max(1, a.fp + a.tn),
  underEnlarge: a.fn / Math.max(1, a.fn + a.tp),
  measMAE: mean(a.measErr),
  ruleConsistency: a.ruleTot ? a.ruleObey / a.ruleTot : 0,
  consistency: mean(Object.values(a.perImg).map((arr: any) => std(arr))),
  baselineOverall: baseByConfig[a.config]?.overall ?? null,
  cost: a.cost,
})).sort((x, y) => y.overall - x.overall);

fs.writeFileSync(path.join(__dirname, "results", OUT_FILE), JSON.stringify(rows, null, 2));
const p = (v: number | null) => (v == null ? " —" : String(Math.round(v * 100)).padStart(3));
console.log("\n=== Prompt · Measurement and threshold ===");
console.log("config".padEnd(40), "acc", "head", "cta", "MAE", "rule", "vs-direct", "σ");
for (const r of rows) {
  const delta = r.baselineOverall != null ? (r.overall - r.baselineOverall) * 100 : null;
  console.log(
    r.config.padEnd(40), p(r.overall), p(r.headline), p(r.cta),
    r.measMAE.toFixed(1).padStart(4), p(r.ruleConsistency),
    (delta == null ? "  —" : (delta >= 0 ? "+" : "") + delta.toFixed(0)).padStart(8),
    (r.consistency * 100).toFixed(0).padStart(3),
  );
}
console.log("\nAccuracy by group, measurement error in points, rule agreement, change from direct and inconsistency.");
console.log("→ benchmark/results/decision-measure-scores.json");
