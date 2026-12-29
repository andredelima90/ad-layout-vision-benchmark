/**
 * Pre-composite a 1:1 master ad onto a TALL story canvas (9:16) BEFORE handing
 * it to the image model — using the **Canvas API** (the same surface used in
 * production; here via @napi-rs/canvas so it runs under Node).
 *
 * Why: feeding the raw square and asking the model to "recompose to 9:16" let
 * the model spread/shrink at will and paste the square as a visible box (the
 * "recorte" cutout). Instead we place the square deterministically inside the
 * platform's safe area and mark the margins with a flat, unmistakable
 * placeholder color; the model then only EXPANDS those margins (outpaint),
 * guided by the precompose prompt.
 *
 * Dead zones are a flat solid fill rather than a sampled/edge-clamped
 * background. Sampling or clamping the ad's own background can end up
 * visually indistinguishable from the real background just inside the square
 * (e.g. a dark room sampled as near-black next to an already near-black real
 * backdrop) — that hides the true boundary from anything reading the image
 * (the agent classifying it, or a viewer), making a subject that sits close
 * to that edge look like it touches the frame when it doesn't. A flat,
 * deliberately artificial fill (default white; see DEADZONE_COLOR below) is
 * always unambiguous: it never blends with a real photographic background, so
 * the true edge of the square stays visible to the agent doing STEP 0/1
 * classification, while the model still treats it as an obvious placeholder
 * to outpaint over.
 *
 * Input ratio == output ratio (both 9:16), so the model treats this as an
 * outpaint/refine of the margins, not a re-imagining of the whole frame.
 */

import { createCanvas, loadImage } from "@napi-rs/canvas";

// Stories dead-zone fill color. Override per-run with DEADZONE_COLOR env var
// (e.g. DEADZONE_COLOR=#FF00FF) to test alternate unmistakable placeholder
// colors without touching this default.
const DEADZONE_COLOR = process.env.DEADZONE_COLOR ?? "#ffffff";

/**
 * Stories placement: full canvas width, anchored by `topMargin`. For stories
 * we anchor near the top (≈20% of height) so the head-top needs minimal
 * upward expansion and torso + background take the larger bottom margin.
 */
export async function precomposeStory(
  master: Buffer,
  width: number,
  height: number,
  topMargin: number
): Promise<Buffer> {
  const img = await loadImage(master);
  const contentW = width; // full width
  const contentH = Math.round(img.height * (contentW / img.width));
  const top = Math.max(0, Math.min(height - contentH, Math.round(topMargin)));

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = DEADZONE_COLOR; // flat solid margins (top + bottom)
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, top, contentW, contentH); // master full-width at top anchor
  return canvas.toBuffer("image/png");
}

/**
 * Reels placement: keep the 1:1 CENTERED HORIZONTALLY and shrunk to clear ALL
 * Reels masks (top ~9%, bottom ~15%, right action rail ~14%), but anchored
 * HIGHER (top-biased) rather than dead-centered vertically — the big breathing
 * room then sits at the bottom (where the caption/nav UI lives anyway).
 *
 * Centered horizontally → left margin == right margin; to clear the 14% rail
 * with a small gap, content width ≤ 1 − 2×0.15 = 0.70.
 */
export async function precomposeReels(
  master: Buffer,
  width: number,
  height: number
): Promise<Buffer> {
  const widthFrac = process.env.REELS_WIDTH_FRAC ? parseFloat(process.env.REELS_WIDTH_FRAC) : 0.7;
  // 0.19 = high placement (0.14 was a touch too high) moved down 5% per user.
  // Richness comes from growing the BODY downward (head-top stays complete), so
  // a high anchor keeps the face up while the frame fills below.
  const topFrac = process.env.REELS_TOP_FRAC ? parseFloat(process.env.REELS_TOP_FRAC) : 0.19;
  const img = await loadImage(master);
  const contentW = Math.round(width * widthFrac);
  const contentH = Math.round(img.height * (contentW / img.width));
  const left = Math.round((width - contentW) / 2); // centered horizontally
  const top = Math.round(height * topFrac); // anchored higher

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; // white margins (all 4 sides)
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, left, top, contentW, contentH);
  return canvas.toBuffer("image/png");
}
