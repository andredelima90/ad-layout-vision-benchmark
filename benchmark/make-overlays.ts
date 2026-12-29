/**
 * Renders the truth.draft.json bounding boxes on top of each input image so a
 * human (and Claude) can visually verify the ground-truth geometry.
 *
 *   npx tsx benchmark/make-overlays.ts [fileFilter]
 *
 * Output: benchmark/overlays/<input>_overlay.png
 * Colors: red = text elements, cyan = subjects, lime = collections.
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
// Prefer the human-validated truth; fall back to the draft.
const validatedPath = path.join(__dirname, "truth", "truth.json");
const truthPath = fs.existsSync(validatedPath) ? validatedPath : path.join(__dirname, "truth", "truth.draft.json");
const truth = JSON.parse(fs.readFileSync(truthPath, "utf8"));
const filter = process.argv[2];

(async () => {
  const dims: Record<string, { width: number; height: number }> = {};
  for (const img of truth.images) {
    if (filter && !img.file.startsWith(filter)) continue;
    const srcPath = path.join(ROOT, "inputs", img.file);
    const src = await loadImage(srcPath);
    const W = src.width;
    const H = src.height;
    dims[img.file] = { width: W, height: H };

    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(src, 0, 0);

    const lw = Math.max(3, Math.round(W / 360)); // scale line width
    const fontPx = Math.max(16, Math.round(W / 45));
    ctx.font = `bold ${fontPx}px Arial`;
    ctx.textBaseline = "top";

    function box(b: number[], color: string, label: string) {
      const [x0, y0, x1, y1] = b;
      const px = (x0 / 100) * W, py = (y0 / 100) * H;
      const pw = ((x1 - x0) / 100) * W, ph = ((y1 - y0) / 100) * H;
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.strokeRect(px, py, pw, ph);
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = color;
      ctx.fillRect(px, Math.max(0, py - fontPx - 6), tw + 10, fontPx + 6);
      ctx.fillStyle = "#000";
      ctx.fillText(label, px + 5, Math.max(0, py - fontPx - 3));
    }

    for (const s of img.subjects ?? []) box(s.bbox, "#00e5ff", "subj");
    if (img.collections?.bbox) box(img.collections.bbox, "#76ff03", `coll:${img.collections.count}`);
    if (img.collections?.numbered_list_bbox) box(img.collections.numbered_list_bbox, "#76ff03", "list");
    for (const e of img.elements ?? []) box(e.bbox, "#ff1744", `${e.role} lh:${e.line_height_pct}`);

    const outPath = path.join(__dirname, "overlays", img.file.replace(/\.[a-z]+$/i, "") + "_overlay.png");
    fs.writeFileSync(outPath, await canvas.encode("png"));
    console.log(`${img.file}: ${W}x${H} -> ${path.basename(outPath)}`);
  }
  if (!filter) {
    fs.writeFileSync(path.join(__dirname, "truth", "canvas-dims.json"), JSON.stringify(dims, null, 2));
    console.log("canvas-dims.json written");
  }
})();
