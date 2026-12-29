/**
 * Scores the decision-quality task (Prompt · Decisão).
 *
 * For each cell, extracts the model's enlarge decision from (a) the mandatory
 * "TYPO: H1 … H2 … CTA …" verdict line and (b) the quoted texts in the
 * ## TYPOGRAPHY section, then compares to the human ground truth per block.
 *
 *   gt=enlarge & model enlarged   → TP (correct enlarge)
 *   gt=enlarge & model kept       → FN (UNDER-enlarge — stays illegible)
 *   gt=keep    & model enlarged   → FP (OVER-enlarge — breaks layout)
 *   gt=keep    & model kept        → TN (correct keep)
 *
 * Reports per config: overall / headline(H1,H2) / CTA accuracy (CTA separate,
 * per Andre — its threshold is fuzzy), over- & under-enlarge rates, and
 * consistency (σ of per-image accuracy across the N samples).
 *
 *   npx tsx benchmark/score-decision.ts
 */
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(__dirname, "results", "decision");
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "decision-truth.json"), "utf8"));
const truthByFile: Record<string, any> = {};
for (const im of truth.images) truthByFile[im.file] = im;

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const std = (a: number[]) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Fuzzy text match: containment of the shorter in the longer, or token Jaccard ≥ 0.5. */
function textMatch(a: string, b: string): boolean {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return false;
  const short = na.length <= nb.length ? na : nb, long = na.length <= nb.length ? nb : na;
  if (short.length >= 8 && long.includes(short.slice(0, Math.min(short.length, 24)))) return true;
  const ta = new Set(na.split(" ")), tb = new Set(nb.split(" "));
  const inter = [...ta].filter((t) => tb.has(t)).length;
  const uni = new Set([...ta, ...tb]).size;
  return uni > 0 && inter / uni >= 0.5;
}

/**
 * Parse the TYPO verdict line → {h1,h2,cta} ∈ enlarge/keep.
 * Segment-based: the verdict can trail the role after a quote or parenthetical
 * ("H2 \"ACCORDING…\" undersized"), so each role owns the text up to the next
 * role token; "undersized" anywhere in that segment wins.
 */
function parseTypo(text: string): Record<string, string> {
  const line = (text.match(/TYPO:[^\n]*/i) || [""])[0];
  const roles = ["H1", "H2", "CTA"];
  const pos = roles
    .map((r) => ({ r, i: line.search(new RegExp(`\\b${r}\\b`, "i")) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i);
  const out: Record<string, string> = {};
  for (let k = 0; k < pos.length; k++) {
    const seg = line.slice(pos[k].i, k + 1 < pos.length ? pos[k + 1].i : line.length);
    if (/undersized/i.test(seg)) out[pos[k].r.toLowerCase()] = "enlarge";
    else if (/\bok\b|n\/?a|none|ineligible/i.test(seg)) out[pos[k].r.toLowerCase()] = "keep";
  }
  return out;
}

/** Extract quoted texts from the ## TYPOGRAPHY section (the blocks the model enlarges). */
function parseQuotes(text: string): string[] {
  const m = text.match(/##\s*TYPOGRAPHY([\s\S]*?)(?:\n##\s|\n```|$)/i);
  if (!m) return [];
  return [...m[1].matchAll(/"([^"]{3,})"/g)].map((q) => q[1]);
}

type Agg = {
  config: string; n: number; ok: number; parseFail: number;
  tp: number; tn: number; fp: number; fn: number;
  hTP: number; hTN: number; hFP: number; hFN: number; // headline (h1,h2)
  cTP: number; cTN: number; cFP: number; cFN: number; // cta
  bodyTotal: number; bodyOver: number;                 // body over-enlarge
  perImageAcc: Record<string, number[]>;               // image → [acc per sample]
  cost: number; latency: number[];
};

const configs: Record<string, Agg> = {};
if (!fs.existsSync(DIR)) { console.error("sem resultados em", DIR); process.exit(1); }

for (const cfgDir of fs.readdirSync(DIR)) {
  const dd = path.join(DIR, cfgDir);
  if (!fs.statSync(dd).isDirectory()) continue;
  for (const f of fs.readdirSync(dd)) {
    if (!f.endsWith(".json")) continue;
    const cell = JSON.parse(fs.readFileSync(path.join(dd, f), "utf8"));
    const t = truthByFile[cell.image];
    if (!t) continue;
    const a = (configs[cell.config] ??= {
      config: cell.config, n: 0, ok: 0, parseFail: 0,
      tp: 0, tn: 0, fp: 0, fn: 0, hTP: 0, hTN: 0, hFP: 0, hFN: 0, cTP: 0, cTN: 0, cFP: 0, cFN: 0,
      bodyTotal: 0, bodyOver: 0, perImageAcc: {}, cost: 0, latency: [],
    });
    a.n++; a.cost += cell.cost_usd || 0; if (cell.latency_ms) a.latency.push(cell.latency_ms);
    if (!cell.ok) continue;
    a.ok++;

    const raw = cell.raw || "";
    const typo = parseTypo(cell.typo ? cell.typo + "\n" + raw : raw);
    const quotes = parseQuotes(raw);
    const hasSignal = Object.keys(typo).length > 0 || quotes.length > 0 || /##\s*TYPOGRAPHY/i.test(raw);
    // A prompt with NO ## TYPOGRAPHY section = "everything OK" (enlarge nothing) — a valid decision.
    if (!hasSignal && !/CLASSIFICATION/i.test(raw)) a.parseFail++;

    let correct = 0, total = 0;
    for (const b of t.blocks) {
      const roleSlot = typo[b.role] || (b.role === "h3" ? undefined : undefined);
      const byRole = roleSlot === "enlarge";
      const byText = quotes.some((q) => textMatch(q, b.text));
      const modelEnlarged = byRole || byText;
      const gtEnlarge = b.gt === "enlarge";
      const ok = modelEnlarged === gtEnlarge;
      total++; if (ok) correct++;

      // overall confusion
      if (gtEnlarge && modelEnlarged) a.tp++;
      else if (gtEnlarge && !modelEnlarged) a.fn++;
      else if (!gtEnlarge && modelEnlarged) a.fp++;
      else a.tn++;

      // per-kind
      if (b.kind === "h1" || b.kind === "h2") {
        if (gtEnlarge && modelEnlarged) a.hTP++; else if (gtEnlarge) a.hFN++; else if (modelEnlarged) a.hFP++; else a.hTN++;
      } else if (b.kind === "cta") {
        if (gtEnlarge && modelEnlarged) a.cTP++; else if (gtEnlarge) a.cFN++; else if (modelEnlarged) a.cFP++; else a.cTN++;
      } else if (b.kind === "body") {
        a.bodyTotal++; if (modelEnlarged) a.bodyOver++;
      }
    }
    (a.perImageAcc[cell.image] ??= []).push(total ? correct / total : 0);
  }
}

const rows = Object.values(configs).map((a) => {
  const acc = (tp: number, tn: number, fp: number, fn: number) => { const d = tp + tn + fp + fn; return d ? (tp + tn) / d : 0; };
  const overall = acc(a.tp, a.tn, a.fp, a.fn);
  const headline = acc(a.hTP, a.hTN, a.hFP, a.hFN);
  const cta = acc(a.cTP, a.cTN, a.cFP, a.cFN);
  const overEnlarge = (a.fp) / Math.max(1, a.fp + a.tn); // of blocks that should stay, % wrongly enlarged
  const underEnlarge = (a.fn) / Math.max(1, a.fn + a.tp); // of blocks that should grow, % missed
  // consistency: σ of per-image accuracy across samples, averaged over images
  const consistency = mean(Object.values(a.perImageAcc).map((arr) => std(arr)));
  return {
    config: a.config, n: a.n, ok: a.ok, parseFail: a.parseFail,
    overall, headline, cta,
    overEnlarge, underEnlarge,
    bodyOverRate: a.bodyTotal ? a.bodyOver / a.bodyTotal : 0,
    consistency,
    tp: a.tp, tn: a.tn, fp: a.fp, fn: a.fn,
    cost: a.cost, latencyAvgMs: mean(a.latency),
  };
}).sort((x, y) => y.overall - x.overall);

fs.writeFileSync(path.join(__dirname, "results", "decision-scores.json"), JSON.stringify(rows, null, 2));

const p = (v: number) => (v * 100).toFixed(0).padStart(3);
console.log("\n=== Prompt · Decision accuracy ===");
console.log("config".padEnd(40), "acc", "head", "cta", "over", "under", "body✗", "σ", "ok");
for (const r of rows) {
  console.log(
    r.config.padEnd(40),
    p(r.overall), p(r.headline), p(r.cta),
    p(r.overEnlarge), p(r.underEnlarge), p(r.bodyOverRate),
    (r.consistency * 100).toFixed(0).padStart(2),
    `${r.ok}/${r.n}${r.parseFail ? " (" + r.parseFail + " noTypo)" : ""}`,
  );
}
console.log("\nAccuracy, headline, CTA, over- and under-enlargement, body promotion and inconsistency.");
console.log("→ benchmark/results/decision-scores.json");
