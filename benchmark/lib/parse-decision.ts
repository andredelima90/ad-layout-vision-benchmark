/**
 * Flexible parsers for the decision task — read BOTH the v2 JSON output
 * (measure/typo objects) AND the legacy v1 free-text (MEASURE:/TYPO: lines).
 * Returns the same shapes the scorers already expect, so the v1↔v2 comparison
 * and any re-score work unchanged regardless of which variant produced the cell.
 */

/** Pull the first balanced JSON object out of raw text (tolerates a ```json fence). */
export function extractJsonObject(raw: string): any | null {
  if (!raw) return null;
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

const ROLES = ["h1", "h2", "cta"] as const;

/** Legacy free-text "MEASURE: H1=2.3% ..." → {h1: 2.3, cta: null}. */
function parseMeasureText(text: string): Record<string, number | null> {
  const line = (text.match(/MEASURE:[^\n]*/i) || [""])[0];
  const out: Record<string, number | null> = {};
  for (const role of ROLES) {
    const m = line.match(new RegExp(`\\b${role}\\b\\s*=\\s*([0-9]+(?:\\.[0-9]+)?)\\s*%`, "i"));
    const na = new RegExp(`\\b${role}\\b\\s*=\\s*n/?a`, "i").test(line);
    out[role] = m ? parseFloat(m[1]) : na ? null : (undefined as any);
  }
  return out;
}

/** Legacy free-text "TYPO: H1 undersized, ..." → {h1: "enlarge", ...}. */
function parseTypoText(text: string): Record<string, string> {
  const line = (text.match(/TYPO:[^\n]*/i) || [""])[0];
  const pos = ["H1", "H2", "CTA"].map((r) => ({ r, i: line.search(new RegExp(`\\b${r}\\b`, "i")) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  const out: Record<string, string> = {};
  for (let k = 0; k < pos.length; k++) {
    const seg = line.slice(pos[k].i, k + 1 < pos.length ? pos[k + 1].i : line.length);
    if (/undersized/i.test(seg)) out[pos[k].r.toLowerCase()] = "enlarge";
    else if (/\bok\b|n\/?a|none|ineligible/i.test(seg)) out[pos[k].r.toLowerCase()] = "keep";
  }
  return out;
}

/** cap-height % per role: number, null (n/a), or undefined (absent). JSON first, then text. */
export function parseMeasureFlex(raw: string): Record<string, number | null> {
  const j = extractJsonObject(raw);
  if (j && j.measure && typeof j.measure === "object") {
    const out: Record<string, number | null> = {};
    for (const role of ROLES) {
      const v = j.measure[role];
      if (v == null) out[role] = undefined as any;
      else if (typeof v === "number") out[role] = v;
      else if (typeof v === "string") out[role] = /n\/?a/i.test(v) ? null : (undefined as any);
      else if (typeof v === "object" && typeof v.cap_height_pct === "number") out[role] = v.cap_height_pct;
      else out[role] = undefined as any;
    }
    return out;
  }
  return parseMeasureText(raw);
}

/** Reconstruct the canonical "MEASURE: H1=2.3% H2=1.6% CTA=n/a" line from a parsed measure. */
export function toMeasureLine(m: Record<string, number | null>): string {
  return "MEASURE: " + ROLES.map((r) => `${r.toUpperCase()}=${typeof m[r] === "number" ? m[r] + "%" : "n/a"}`).join(" ");
}

/** Reconstruct the canonical "TYPO: H1 undersized, CTA ok" line from a parsed verdict. */
export function toTypoLine(t: Record<string, string>): string {
  const parts = ROLES.filter((r) => t[r]).map((r) => `${r.toUpperCase()} ${t[r] === "enlarge" ? "undersized" : "ok"}`);
  return "TYPO: " + parts.join(", ");
}

/** verdict per role: "enlarge" | "keep". JSON first, then text. (undersized→enlarge, ok/na→keep) */
export function parseTypoFlex(raw: string): Record<string, string> {
  const j = extractJsonObject(raw);
  if (j && j.typo && typeof j.typo === "object") {
    const out: Record<string, string> = {};
    for (const role of ROLES) {
      const v = (j.typo[role] ?? "").toString().toLowerCase();
      if (!v) continue;
      out[role] = /undersized/.test(v) ? "enlarge" : "keep";
    }
    return out;
  }
  return parseTypoText(raw);
}
