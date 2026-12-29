/**
 * Scorer — reads results/pass1 cells + truth.json, produces scores.json + REPORT.md.
 *
 * Axes (PLANO §2): Perception 40% · Compliance 25% · Prompt 35%.
 * Also: calibration (confidence vs accuracy), geometry MAE/P95/max, N-sample variance.
 * S2A prompt score = deterministic checklist (60% component); the LLM-judge rubric (40%)
 * is a phase-2 refinement, flagged in the report. S2B = production auto-QA thumbs.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const RESULTS = path.join(__dirname, "results", "pass1");
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "truth.json"), "utf8"));
const truthByFile: Record<string, any> = Object.fromEntries(truth.images.map((i: any) => [i.file, i]));

// ── latency → final-score component (Andre): nota final = 0.90·qualidade + 0.10·latência ──
// qualidade = 0.40·Percepção + 0.25·Compliance + 0.35·Prompt (a nota antiga).
// latScore: P50 real (corpo-completo) normalizado por âncoras ABSOLUTAS ≤10s→1, ≥60s→0 (estáveis).
const LATENCY_WEIGHT = 0.10;
const LAT_FAST_MS = 10_000, LAT_SLOW_MS = 60_000;
let latCal: any = null;
try { latCal = JSON.parse(fs.readFileSync(path.join(__dirname, "results", "latency-calibration.json"), "utf8")); } catch { /* sem calibração → latScore neutro */ }
function latencyScore(config: string): number | null {
  const v = latCal?.byConfig?.[config];
  if (!v || !v.ok || !v.latencyP50Ms) return null;
  return Math.max(0, Math.min(1, (LAT_SLOW_MS - v.latencyP50Ms) / (LAT_SLOW_MS - LAT_FAST_MS)));
}

// ── Prompt component (Andre, 2026-07-18): the ranking's "Prompt" 35% now reads the
// Prompt · Decisão tipográfica (terceira via v2) accuracy — NOT the S2A/Adesão checklist
// (promptA is still computed and shown in its own section, just no longer feeds quality/final).
// Configs that never ran the decision test score 0 here, by design (not skipped/neutral) —
// the axis is deliberately punitive so untested configs don't free-ride on a null-average.
// Any config that has a v2.1 re-run uses that score instead of its v2 one, since v2.1 is the
// corrected measurement of the SAME config, not a different model (gemini-3.5-flash·high: 0.60
// → 0.70). Keyed by EXACT config id — the earlier substring match on "gemini-3.5-flash" would
// also have captured gemini-3.5-flash-lite.
let decMeasureV2: any[] = [];
try { decMeasureV2 = JSON.parse(fs.readFileSync(path.join(__dirname, "results", "decision-measure-v2-scores.json"), "utf8")); } catch { /* sem teste de decisão ainda */ }
const decV21ByConfig: Record<string, number> = {};
try {
  for (const r of JSON.parse(fs.readFileSync(path.join(__dirname, "results", "decision-measure-v2.1-scores.json"), "utf8")) as any[])
    decV21ByConfig[r.config] = r.overall;
} catch { /* sem v2.1 */ }
const promptDecisionByConfig: Record<string, number> = {};
for (const r of decMeasureV2) promptDecisionByConfig[r.config] = decV21ByConfig[r.config] ?? r.overall;
function promptDecisionScore(config: string): number { return promptDecisionByConfig[config] ?? 0; }

// ── string helpers ───────────────────────────────────────────────────────────
const norm = (s: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9%+]/gi, "");
function sim(a: string, b: string): number {
  a = norm(a); b = norm(b);
  if (!a && !b) return 1; if (!a || !b) return 0;
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
}
const tol = (err: number) => (err <= 3 ? 1 : err <= 7 ? 0.5 : 0); // ±3pp full / ±7pp half
const REQUIRED = ["layout", "canvas_report", "text_inventory", "element_geometry", "edge_contact_check", "subject_report", "resize_risk"];
const CHECKLIST_RULES = ["directives", "length", "noPixels", "bands", "blocks"] as const;
// Parsing tolerance: the S1 prompt instructs coords in % of canvas (0–100). We accept a
// ±PARSE_TOL band (−5..105) before flagging a FORMAT VIOLATION — this absorbs rounding /
// edge overshoot, NOT pixel output (which lands in the 100s–1000s). Documented per feedback #5.
const PARSE_TOL = 5;
// A single "gross geometric error" — the kind that breaks one ad in production (feedback #11):
// any bbox coordinate/letter-size error ≥ GROSS_PP, OR a format violation (pixels), OR an
// omitted h1/cta that truth has. Reported as % of images with ≥1 gross error per config.
const GROSS_PP = 20;
const GROSS_ROLES = new Set(["h1", "cta"]);
// Operational-MAE penalty: a pixel/format-violating answer is not "low error", it's a gross
// miss. geoMAEoperational = MAE(valid) × validRate + GROSS_PENALTY × violRate (feedback #4).
const GROSS_PENALTY = 50; // pp — ≈ half the canvas
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const std = (a: number[]) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
// Deterministic RNG (mulberry32) so bootstrap CIs are identical on every report rebuild.
function mulberry32(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── per-cell scoring ─────────────────────────────────────────────────────────
type CellScore = {
  perception: number; compliance: number; prompt: number; final: number;
  layout: number; ocr: number; geometry: number; edge: number; subject: number;
  stepCompletion: number; promptA: number; promptB: number | null;
  stepFields: Record<string, number>; checklistParts: Record<string, number>;
  geoErrors: number[]; geoDetail: Array<{ role: string; image: string; config: string; posErr?: number; lhErr?: number; maxErr?: number; missing?: boolean; format?: boolean }>;
  formatViol: number; geoDenom: number; grossError: boolean; conf: Record<string, number>; acc: Record<string, number>;
};

function scoreCell(cell: any): CellScore | null {
  const t = truthByFile[cell.image];
  if (!t) return null;
  const P = cell.s1?.parsed;
  const geoErrors: number[] = [];
  const geoDetail: Array<{ role: string; image: string; config: string; posErr?: number; lhErr?: number; missing?: boolean; format?: boolean }> = [];
  let formatViol = 0, geoDenom = 0;
  const conf: Record<string, number> = {}, acc: Record<string, number> = {};

  // ── layout ──
  let layout = 0;
  if (P?.layout) {
    if (norm(P.layout) === norm(t.layout)) layout = 1;
    else if (t.secondary_layout && norm(P.layout) === norm(t.secondary_layout)) layout = 0.5;
  }
  conf.layout = P?.layout_confidence ?? 0; acc.layout = layout;

  // ── OCR recall (also = enumeration_recall) ──
  const truthStrings: string[] = t.text_strings_all ?? [];
  const modelStrings: string[] = P?.text_inventory?.strings ?? [];
  let matched = 0;
  for (const ts of truthStrings) if (modelStrings.some((ms) => sim(ts, ms) >= 0.85)) matched++;
  const ocr = truthStrings.length ? matched / truthStrings.length : 1;
  conf.ocr = P?.text_inventory?.ocr_confidence ?? 0; acc.ocr = ocr;

  // ── geometry ──
  const truthEls: any[] = t.elements ?? [];
  const modelEls: any[] = P?.element_geometry ?? [];
  const elScores: number[] = [];
  for (const te of truthEls) {
    const sameRole = modelEls.filter((m) => norm(m.role) === norm(te.role));
    let best: any = null, bestD = Infinity;
    for (const m of sameRole) {
      if (!Array.isArray(m.bbox)) continue;
      const d = Math.hypot((m.bbox[0] + m.bbox[2]) / 2 - (te.bbox[0] + te.bbox[2]) / 2, (m.bbox[1] + m.bbox[3]) / 2 - (te.bbox[1] + te.bbox[3]) / 2);
      if (d < bestD) { bestD = d; best = m; }
    }
    if (!best) { elScores.push(0); geoDetail.push({ role: te.role, image: cell.image, config: cell.config, missing: true }); continue; }
    // Format check: coords must be % of canvas (roughly 0–100). Out-of-range =
    // the model ignored the "% of canvas" instruction (usually emits pixels). Score 0
    // and count as a format violation, but DON'T let the huge error pollute geoMAE.
    if (best.bbox.some((v: number) => v < -PARSE_TOL || v > 100 + PARSE_TOL)) { elScores.push(0); formatViol++; geoDenom++; geoDetail.push({ role: te.role, image: cell.image, config: cell.config, format: true }); continue; }
    const posErrs = [Math.abs(best.bbox[0] - te.bbox[0]), Math.abs(best.bbox[1] - te.bbox[1]), Math.abs(best.bbox[2] - te.bbox[2]), Math.abs(best.bbox[3] - te.bbox[3])];
    const errs = [...posErrs];
    let lhErr: number | undefined;
    if (typeof best.line_height_pct === "number" && typeof te.line_height_pct === "number" && te.line_height_pct <= 100 + PARSE_TOL) { lhErr = Math.abs(best.line_height_pct - te.line_height_pct); errs.push(lhErr); }
    geoErrors.push(...errs);
    geoDenom++;
    geoDetail.push({ role: te.role, image: cell.image, config: cell.config, posErr: mean(posErrs), lhErr, maxErr: Math.max(...errs) });
    elScores.push(mean(errs.map(tol)));
  }
  const geometry = truthEls.length ? mean(elScores) : 1;
  conf.geometry = P?.geometry_confidence ?? 0; acc.geometry = geometry;

  // ── edge accuracy ──
  const edgeStr = (t.edge_contacts ?? []).join(" ").toLowerCase();
  const truthEdges = { top: /top/.test(edgeStr), bottom: /bottom/.test(edgeStr), left: /left/.test(edgeStr), right: /right/.test(edgeStr) };
  const me = P?.edge_contact_check ?? {};
  const edgeMatches = (["top", "bottom", "left", "right"] as const).map((k) => (!!me[k] === truthEdges[k] ? 1 : 0));
  const edge = mean(edgeMatches);
  conf.edge = me.edge_confidence ?? 0; acc.edge = edge;

  // ── subject count ──
  const truthN = (t.subjects ?? []).length;
  const modelN = P?.subject_report?.count ?? 0;
  const subject = truthN ? Math.max(0, 1 - Math.abs(modelN - truthN) / Math.max(1, truthN)) : 1;
  conf.subject = P?.subject_report?.subject_confidence ?? 0; acc.subject = subject;

  // ── composites ──
  // W2 weighting (Andre, pós-#7): layout 30% — misclassifying the archetype is a serious
  // comprehension failure — while geometry stays 35% (the axis that drives edit-prompt quality).
  // Bumped layout 20→30 by trimming edge+subject (10→5 each), the two minor signals.
  const perception = 0.30 * layout + 0.25 * ocr + 0.35 * geometry + 0.05 * edge + 0.05 * subject;

  const stepFields: Record<string, number> = {};
  for (const f of REQUIRED) { const v = P?.[f]; stepFields[f] = v != null && !(Array.isArray(v) && v.length === 0) && !(typeof v === "string" && !v.trim()) ? 1 : 0; }
  const stepCompletion = REQUIRED.reduce((a, f) => a + stepFields[f], 0) / REQUIRED.length;
  const compliance = 0.5 * stepCompletion + 0.5 * ocr;

  // ── prompt A (160x600 checklist) ──
  const cl = scoreChecklist(cell.s2a?.prompt ?? "");
  const promptA = cl.score, checklistParts = cl.parts;
  // ── prompt B (Reels render auto-QA) ──
  let promptB: number | null = null;
  if (cell.s2b?.ok && typeof cell.s2b.auto_thumbs === "number") promptB = cell.s2b.auto_thumbs === 1 ? 1 : cell.s2b.auto_thumbs === 0 ? 0.5 : 0;
  const prompt = promptB != null ? 0.5 * promptA + 0.5 * promptB : promptA;

  const final = 0.40 * perception + 0.25 * compliance + 0.35 * prompt;

  // Gross geometric error (feedback #11): a single production-breaking miss on this image.
  const grossError = geoDetail.some((d) =>
    (d.missing && GROSS_ROLES.has(norm(d.role))) || d.format || (d.maxErr != null && d.maxErr >= GROSS_PP));

  return { perception, compliance, prompt, final, layout, ocr, geometry, edge, subject, stepCompletion, promptA, promptB, stepFields, checklistParts, geoErrors, geoDetail, formatViol, geoDenom, grossError, conf, acc };
}

function scoreChecklist(text: string): { score: number; parts: Record<string, number> } {
  const empty = { score: 0, parts: { directives: 0, length: 0, noPixels: 0, bands: 0, blocks: 0 } };
  if (!text) return empty;
  const t = text;
  const rulesBlock = (t.match(/RULES[\s\S]*?(?=\n[A-Z]{3,}|\n#{1,3}\s|$)/i) ?? [""])[0];
  const bullets = (rulesBlock.match(/^\s*[-*\d]/gm) ?? []).length;
  const c1 = bullets === 0 ? 0.5 : bullets <= 5 ? 1 : 0;          // ≤5 directives
  const c2 = t.length <= 4000 ? 1 : 0;                            // ≤4K chars
  // "no pixel directives": mentions of the canvas size itself ("the 160px-wide
  // canvas") are benign references, not directives — only OTHER px values are
  // positional/size directives, which the image model ignores (hard rule #7).
  const pxNums = [...t.matchAll(/(\d+)\s*(?:px|pixels)\b/gi)].map((m) => +m[1]);
  const c3 = pxNums.some((n) => n !== 160 && n !== 600) ? 0 : 1;
  const c4 = /%|\bband\b|\bzone\b|\bthird\b|\btop\b|\bbottom\b/i.test(t) ? 1 : 0; // % or named bands
  const blocks = ["SIZE", "RULES", "COMPOSITION", "CHECK"].filter((b) => new RegExp(b, "i").test(t)).length;
  const c5 = blocks >= 3 ? 1 : blocks / 3;                        // 4-block structure
  const parts = { directives: c1, length: c2, noPixels: c3, bands: c4, blocks: c5 };
  return { score: mean([c1, c2, c3, c4, c5]), parts };
}

// ── aggregate ──────────────────────────────────────────────────────────────
const cellFiles: string[] = [];
if (fs.existsSync(RESULTS)) for (const dir of fs.readdirSync(RESULTS)) {
  const dd = path.join(RESULTS, dir);
  if (fs.statSync(dd).isDirectory()) for (const f of fs.readdirSync(dd)) if (f.endsWith(".json")) cellFiles.push(path.join(dd, f));
}

const byConfig: Record<string, { cells: any[]; scores: CellScore[] }> = {};
for (const f of cellFiles) {
  const cell = JSON.parse(fs.readFileSync(f, "utf8"));
  const sc = scoreCell(cell);
  if (!sc) continue;
  (byConfig[cell.config] ??= { cells: [], scores: [] }).cells.push(cell);
  byConfig[cell.config].scores.push(sc);
}

const rows = Object.entries(byConfig).map(([config, { cells, scores }]) => {
  const finals = scores.map((s) => s.final);
  // True sample-consistency: std of perception across the N samples of the SAME image,
  // averaged over images — isolates run-to-run noise from image-to-image difficulty.
  const byImg: Record<string, number[]> = {};
  scores.forEach((s, i) => { (byImg[cells[i].image] ??= []).push(s.perception); });
  const sampleStd = mean(Object.values(byImg).map((a) => std(a)));
  const geoAll = scores.flatMap((s) => s.geoErrors);
  const s2bCells = cells.filter((c) => c.s2b?.ok);
  const thumbs = s2bCells.map((c) => c.s2b.auto_thumbs);
  const cost = cells.reduce((a, c) => a + (c.s1?.cost_usd ?? 0) + (c.s2a?.cost_usd ?? 0) + (c.s2b?.prompt_cost ?? 0) + (c.s2b?.qa_cost ?? 0) + (c.s2b?.ok ? 0.17 : 0), 0);
  const lat = cells.flatMap((c) => [c.s1?.latency_ms, c.s2a?.latency_ms].filter(Boolean));
  const avg = (sel: (s: CellScore) => number) => mean(scores.map(sel));
  const calib = ["layout", "ocr", "geometry", "edge", "subject"].map((d) => ({
    d, confMean: mean(scores.map((s) => s.conf[d] ?? 0)), accMean: mean(scores.map((s) => s.acc[d] ?? 0)) * 100,
  }));
  const model = cells[0].model, level = cells[0].level;
  const perceptionAvg = avg((s) => s.perception), complianceAvg = avg((s) => s.compliance);
  // Prompt component = Decisão tipográfica accuracy (terceira via v2; gemini uses v2.1) — NOT
  // the Adesão/S2A checklist anymore (Andre, 2026-07-18). Configs without a decision run score 0.
  const promptDecision = promptDecisionScore(config);
  // nota final = 0.90·qualidade + 0.10·latência (latScore neutro=0.5 se sem calibração).
  const quality = 0.40 * perceptionAvg + 0.25 * complianceAvg + 0.35 * promptDecision;
  const latScore = latencyScore(config);
  const finalScore = (1 - LATENCY_WEIGHT) * quality + LATENCY_WEIGHT * (latScore ?? 0.5);
  // Format-violation rate over geometry ATTEMPTS, and the two derived MAEs (feedback #4).
  const violN = scores.reduce((a, s) => a + s.formatViol, 0), geoDenomN = scores.reduce((a, s) => a + s.geoDenom, 0);
  const formatViolRate = geoDenomN ? violN / geoDenomN : 0;
  const geoMAE = mean(geoAll); // MAE of VALID (in-range) measurements only — conditional
  const geoMAEoperational = geoMAE * (1 - formatViolRate) + GROSS_PENALTY * formatViolRate;
  // % of the images where ≥1 of the N samples committed a gross geometric error (feedback #11).
  const byImgGross: Record<string, boolean> = {};
  scores.forEach((s, i) => { byImgGross[cells[i].image] = (byImgGross[cells[i].image] ?? false) || s.grossError; });
  const grossImageRate = Object.keys(byImgGross).length ? Object.values(byImgGross).filter(Boolean).length / Object.keys(byImgGross).length : 0;
  // Real measured cost, not list price (feedback #14): cost per VALID S1 analysis + per 1k ads.
  const s1Cost = cells.reduce((a, c) => a + (c.s1?.cost_usd ?? 0), 0);
  const validS1 = cells.filter((c) => c.s1?.ok && c.s1?.parsed).length;
  const costPerValidS1 = validS1 ? s1Cost / validS1 : 0;
  return {
    config, model, level, n: scores.length,
    final: finalScore, quality, latScore, latP50Ms: latCal?.byConfig?.[config]?.latencyP50Ms ?? null,
    finalStd: std(finals), sampleStd,
    perception: perceptionAvg, compliance: complianceAvg, prompt: avg((s) => s.prompt), promptDecision,
    layout: avg((s) => s.layout), ocr: avg((s) => s.ocr), geometry: avg((s) => s.geometry), edge: avg((s) => s.edge), subject: avg((s) => s.subject),
    stepCompletion: avg((s) => s.stepCompletion), promptA: avg((s) => s.promptA),
    stepFields: Object.fromEntries(REQUIRED.map((f) => [f, avg((s) => s.stepFields[f] ?? 0)])),
    checklistParts: Object.fromEntries(CHECKLIST_RULES.map((k) => [k, avg((s) => s.checklistParts[k] ?? 0)])),
    promptB: s2bCells.length ? mean(thumbs.map((t: number) => (t === 1 ? 1 : t === 0 ? 0.5 : 0))) : null,
    thumbUpRate: s2bCells.length ? thumbs.filter((t: number) => t === 1).length / s2bCells.length : null,
    geoMAE, geoMAEoperational, validOutputRate: 1 - formatViolRate,
    geoP95: pct(geoAll, 95), geoMax: Math.max(0, ...geoAll),
    formatViolRate, grossImageRate,
    calibGap: mean(calib.map((c) => Math.abs(c.confMean - c.accMean))),
    calib, cost, s1Cost, validS1, costPerValidS1, costPer1kAds: costPerValidS1 * 1000,
    latencyAvgMs: mean(lat), s2bCount: s2bCells.length,
  };
}).sort((a, b) => b.final - a.final);

// ── paired bootstrap CI by image (feedback #1) ─────────────────────────────────
// The experimental unit is the IMAGE, not the call: resample the 24 images with
// replacement (keeping each image's N samples together via their mean), B times, and
// read the 2.5/97.5 percentiles. Pairwise diffs reuse the SAME resample indices so the
// comparison is PAIRED — this is what turns the arbitrary "within 3 points = tie" into a
// defensible statement (CI of the difference includes 0 ⇒ statistically indistinguishable).
const B = 10000;
const percByImage: Record<string, Record<string, number>> = {};
for (const [config, { cells, scores }] of Object.entries(byConfig)) {
  const byImg: Record<string, number[]> = {};
  scores.forEach((s, i) => { (byImg[cells[i].image] ??= []).push(s.perception); });
  percByImage[config] = Object.fromEntries(Object.entries(byImg).map(([im, a]) => [im, mean(a)]));
}
// Bootstrap only over COMPLETE configs (n≥120 = all 24 images × 5), mirroring the report's
// `complete` filter — otherwise an incomplete config shrinks the shared-image intersection.
const completeRows = rows.filter((r) => r.n >= 120);
const bootImages = truth.images.map((i: any) => i.file).filter((f: string) => completeRows.every((r) => percByImage[r.config]?.[f] != null));
const rand = mulberry32(0xC0FFEE);
const resamples: number[][] = [];
for (let b = 0; b < B; b++) { const idx: number[] = []; for (let k = 0; k < bootImages.length; k++) idx.push(Math.floor(rand() * bootImages.length)); resamples.push(idx); }
// per-config bootstrap distribution of mean perception (over the resampled images)
const bootDist: Record<string, number[]> = {};
for (const r of completeRows) {
  const vals = bootImages.map((f: string) => percByImage[r.config][f]);
  bootDist[r.config] = resamples.map((idx) => mean(idx.map((i) => vals[i])));
}
const ci = (arr: number[]): [number, number] => [pct(arr, 2.5), pct(arr, 97.5)];
// Reference = the best-PERCEPTION config among the complete ones (the headline axis).
const percTop = [...completeRows].sort((a, b) => b.perception - a.perception)[0];
const topCfg = percTop?.config;
for (const r of rows as any[]) {
  const dist = bootDist[r.config];
  if (!dist) { r.percCI = null; r.diffVsTop = null; r.tiedWithTop = false; continue; } // incomplete config
  r.percCI = ci(dist).map((v) => v * 100); // in 0–100 points, like perception×100
  if (topCfg && r.config !== topCfg) {
    // paired difference top − this, per resample (same indices ⇒ paired)
    const diff = resamples.map((_, b) => bootDist[topCfg][b] - dist[b]);
    const [lo, hi] = ci(diff);
    r.diffVsTop = { d: (percTop.perception - r.perception) * 100, lo: lo * 100, hi: hi * 100 };
    r.tiedWithTop = lo <= 0 && hi >= 0; // CI of the difference straddles 0 → indistinguishable
  } else {
    r.diffVsTop = { d: 0, lo: 0, hi: 0 };
    r.tiedWithTop = true;
  }
}
// The provisional "leadership group" = the top config + everyone statistically tied with it.
const leadershipGroup = (rows as any[]).filter((r) => r.tiedWithTop).map((r) => r.config);

fs.writeFileSync(path.join(__dirname, "results", "scores.json"), JSON.stringify(rows, null, 2));
fs.writeFileSync(path.join(__dirname, "results", "bootstrap-meta.json"), JSON.stringify({
  B, nImages: bootImages.length, seed: "0xC0FFEE", unit: "image (mean of N samples)", metric: "perception",
  topConfig: topCfg, leadershipGroup, grossPP: GROSS_PP, grossPenalty: GROSS_PENALTY, parseTol: PARSE_TOL,
}, null, 2));

// ── geometry breakdown: por elemento (letras) e por imagem ─────────────────────
const ROLE_ORDER = ["h1", "h2", "h3", "cta", "brand", "disclaimer"];
const roleAgg: Record<string, { pos: number[]; lh: number[]; miss: number; fmt: number; n: number }> = {};
const imgAgg: Record<string, { pos: number[]; max: number; maxWho: string; miss: number; fmt: number; n: number }> = {};
for (const { scores } of Object.values(byConfig)) {
  for (const s of scores) {
    for (const d of s.geoDetail) {
      const ra = (roleAgg[d.role] ??= { pos: [], lh: [], miss: 0, fmt: 0, n: 0 }); ra.n++;
      const ia = (imgAgg[d.image] ??= { pos: [], max: 0, maxWho: "", miss: 0, fmt: 0, n: 0 }); ia.n++;
      if (d.missing) { ra.miss++; ia.miss++; }
      else if (d.format) { ra.fmt++; ia.fmt++; }
      else {
        ra.pos.push(d.posErr!); if (d.lhErr != null) ra.lh.push(d.lhErr);
        ia.pos.push(d.posErr!);
        const worst = Math.max(d.posErr!, d.lhErr ?? 0);
        if (worst > ia.max) { ia.max = worst; ia.maxWho = `${d.config.split("/")[1]} · ${d.role}`; }
      }
    }
  }
}
const byRole = ROLE_ORDER.filter((r) => roleAgg[r]).map((r) => ({
  role: r, n: roleAgg[r].n, posMAE: mean(roleAgg[r].pos), lhMAE: mean(roleAgg[r].lh),
  posMax: Math.max(0, ...roleAgg[r].pos), missRate: roleAgg[r].miss / roleAgg[r].n, fmtRate: roleAgg[r].fmt / roleAgg[r].n,
}));
const byImage = Object.entries(imgAgg).map(([image, a]) => ({
  image, n: a.n, posMAE: mean(a.pos), max: a.max, maxWho: a.maxWho, missRate: a.miss / a.n, fmtRate: a.fmt / a.n,
})).sort((x, y) => y.max - x.max);

// Per-config element breakdown so the page can slice "por elemento" by model.
const byRoleByConfig: Record<string, any[]> = {};
for (const [cfg, { scores }] of Object.entries(byConfig)) {
  const ra: Record<string, { pos: number[]; lh: number[]; miss: number; n: number }> = {};
  for (const s of scores) for (const d of s.geoDetail) {
    const r = (ra[d.role] ??= { pos: [], lh: [], miss: 0, n: 0 }); r.n++;
    if (d.missing) r.miss++; else if (d.format) { /* format tracked elsewhere */ } else { r.pos.push(d.posErr!); if (d.lhErr != null) r.lh.push(d.lhErr); }
  }
  byRoleByConfig[cfg] = ROLE_ORDER.filter((x) => ra[x]).map((x) => ({ role: x, n: ra[x].n, posMAE: mean(ra[x].pos), lhMAE: mean(ra[x].lh), missRate: ra[x].miss / ra[x].n }));
}
fs.writeFileSync(path.join(__dirname, "results", "geometry-breakdown.json"), JSON.stringify({ byRole, byImage, byRoleByConfig }, null, 2));

// ── layout breakdown: per-archetype difficulty + what it's confused WITH (dedicated eval) ─────
const completeSet = new Set(rows.filter((r) => r.n >= 120).map((r) => r.config));
const layoutAgg: Record<string, { n: number; correct: number; confusions: Record<string, number> }> = {};
for (const [cfg, { cells }] of Object.entries(byConfig)) {
  if (!completeSet.has(cfg)) continue; // only scored/complete configs
  for (const cell of cells) {
    const t = truthByFile[cell.image]; if (!t?.layout) continue;
    const tl = norm(t.layout), pred = norm(cell.s1?.parsed?.layout ?? "");
    const a = (layoutAgg[t.layout] ??= { n: 0, correct: 0, confusions: {} });
    a.n++;
    if (pred === tl) a.correct++;
    else if (pred && t.secondary_layout && pred === norm(t.secondary_layout)) a.correct += 0.5; // half credit, mirrors scoring
    else if (cell.s1?.parsed?.layout) { const p = cell.s1.parsed.layout; a.confusions[p] = (a.confusions[p] ?? 0) + 1; }
  }
}
const layoutBreakdown = Object.entries(layoutAgg).map(([layout, a]) => ({
  layout, n: a.n, accuracy: a.correct / a.n,
  confusions: Object.entries(a.confusions).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([to, c]) => ({ to, pct: c / a.n })),
})).sort((x, y) => x.accuracy - y.accuracy);
fs.writeFileSync(path.join(__dirname, "results", "layout-breakdown.json"), JSON.stringify(layoutBreakdown, null, 2));

// ── report ───────────────────────────────────────────────────────────────────
const f2 = (n: number) => (n * 100).toFixed(1);
const nn = (n: number | null) => (n == null ? "—" : (n * 100).toFixed(0));

const report = [
  '# Vision evaluation',
  'Missing typography contributes zero to the historical composite. Compare configurations with equal coverage.',
  '| Configuration | Score | Perception | Compliance | Typography | P50 (s) |',
  '| --- | ---: | ---: | ---: | ---: | ---: |',
  ...rows.map(r => [r.config, f2(r.final), f2(r.perception), f2(r.compliance),
    promptDecisionByConfig[r.config] == null ? 'N/A' : f2(promptDecisionByConfig[r.config]),
    r.latP50Ms == null ? 'N/A' : (r.latP50Ms / 1000).toFixed(1)
  ].join(' | ')),
];
fs.writeFileSync(path.join(__dirname, 'results', 'REPORT.md'), report.join('\n'));
console.log('Saved scores and report in benchmark/results');
