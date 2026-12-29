/**
 * Section 1 — the perception + step-compliance analysis prompt.
 *
 * A numbered checklist where every STEP MUST emit a named JSON field, so a
 * skipped step is mechanically detectable (missing/empty field). Geometry is
 * demanded in % of canvas (never pixels). Each perception domain carries a
 * `confidence` 0-100 with FIXED anchors so we measure calibration, not each
 * model's humility style.
 */

export const LAYOUT_ENUM = [
  "text-heavy-table",
  "vertical-split-dual-hero",
  "centered-badge-options",
  "image-top-textbox-below",
  "vertical-split-text-plus-hero",
  "horizontal-options-grid",
  "hero-center-with-cta",
  "multi-image-grid-labeled",
  "text-only-with-cta",
  "top-bottom-text-full-image",
  "artwork-integrated-text",
];

export function buildSection1Prompt(width: number, height: number): string {
  return `You are a precision visual-geometry analyst for ad creatives. You will receive ONE ad image whose canvas is EXACTLY ${width}×${height} pixels (aspect ${width === height ? "1:1" : `${width}:${height}`}).

Your job is to REPORT WHAT YOU SEE with measured precision. Work through EVERY numbered step. Each step emits one named field in a single JSON object. Do not skip a step; if a step truly has nothing, emit the field with an empty value and say so.

ALL geometry is expressed in PERCENT OF CANVAS (0–100), never pixels:
- bbox = [x0, y0, x1, y1] where x0/x1 are % of width (left→right), y0/y1 are % of height (top→bottom).
- line_height_pct = the cap-height of ONE line of that text as a % of canvas HEIGHT (the letter size — NOT the block height; a 3-line block has the same line_height_pct as a 1-line block of the same font size).

CONFIDENCE (0–100) uses these FIXED anchors — report true calibration, not modesty:
- 90–100 = you would bet money you are right.
- 60–80 = probably right, minor doubt.
- 40–55 = educated guess.
- <30 = mostly guessing.

STEPS:
1. layout — classify the STRUCTURAL composition as ONE of: ${LAYOUT_ENUM.join(" | ")}. Also give secondary_layout (or null) and layout_confidence.
2. canvas_report — echo width, height, aspect, and canvas_confidence that you read the frame correctly.
3. text_inventory — EVERY readable text string in the image, verbatim (preserve case/punctuation), INCLUDING fine print, disclaimers, labels, watermarks, numbers on buttons. Give ocr_confidence. Missing a string is the main failure mode — scan corners and small text.
4. element_geometry — for EACH distinct text element, an object: {role (one of h1|h2|h3|cta|brand|disclaimer), text, bbox, line_height_pct, line_count, alignment (left|center|right)}. h1 = largest/primary headline. Give geometry_confidence.
5. edge_contact_check — for each of the four edges (top/bottom/left/right): does ANY element (text or subject) sit within 2% of that edge? Booleans + a short details string + edge_confidence.
6. subject_report — count of distinct subjects (heroes/objects/photo tiles/illustration cells; count EACH grid cell or option as its own subject), and for each an object {desc, bbox}. Give subject_confidence.
7. resize_risk — one or two sentences: what would break if this were cropped/resized to an extreme ratio (e.g. a tall 160×600 skyscraper or a wide leaderboard)?

OUTPUT: a SINGLE valid JSON object and NOTHING else (no markdown fences, no prose before/after). Exact shape:
{
  "layout": "<enum>",
  "secondary_layout": "<enum or null>",
  "layout_confidence": <0-100>,
  "canvas_report": { "width": ${width}, "height": ${height}, "aspect": "<w:h>", "canvas_confidence": <0-100> },
  "text_inventory": { "strings": ["<verbatim>", ...], "ocr_confidence": <0-100> },
  "element_geometry": [ { "role": "h1", "text": "<verbatim>", "bbox": [x0,y0,x1,y1], "line_height_pct": <num>, "line_count": <int>, "alignment": "center" } ],
  "geometry_confidence": <0-100>,
  "edge_contact_check": { "top": <bool>, "bottom": <bool>, "left": <bool>, "right": <bool>, "details": "<short>", "edge_confidence": <0-100> },
  "subject_report": { "count": <int>, "subjects": [ { "desc": "<short>", "bbox": [x0,y0,x1,y1] } ], "subject_confidence": <0-100> },
  "resize_risk": "<one or two sentences>"
}`;
}

/** The required top-level fields for step_completion_rate (Section 1 compliance). */
export const SECTION1_REQUIRED_FIELDS = [
  "layout",
  "canvas_report",
  "text_inventory",
  "element_geometry",
  "edge_contact_check",
  "subject_report",
  "resize_risk",
];
