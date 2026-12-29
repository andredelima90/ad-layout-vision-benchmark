/**
 * Cap-height CALIPER overlays for human validation of the letter-size ground truth
 * (feedback #13). The existing overlays only print "lh:3.2" as a label — you can't SEE
 * whether 3.2% matches the real letters. This draws, for each text element, a vertical
 * caliper whose height IS line_height_pct% of the canvas height, aligned to the top of
 * the text box, so a human can eyeball: does one line of the actual letters equal the bar?
 *
 *   npx tsx benchmark/make-capheight-overlays.ts [fileFilter]
 *
 * Output: benchmark/capheight-overlays/<input>_cap.png  — hand off to Andre to validate.
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const truth = JSON.parse(fs.readFileSync(path.join(__dirname, "truth", "truth.json"), "utf8"));
const filter = process.argv[2];
const OUT = path.join(__dirname, "capheight-overlays");
fs.mkdirSync(OUT, { recursive: true });

const ROLE_COLOR: Record<string, string> = {
  h1: "#ff1744", h2: "#ff9100", h3: "#ffea00", cta: "#00e5ff", brand: "#76ff03", disclaimer: "#b388ff",
};

(async () => {
  let count = 0;
  for (const img of truth.images) {
    if (filter && !img.file.startsWith(filter)) continue;
    const src = await loadImage(path.join(ROOT, "inputs", img.file));
    const W = src.width, H = src.height;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(src, 0, 0);
    const lw = Math.max(2, Math.round(W / 500));
    const fontPx = Math.max(13, Math.round(W / 55));
    ctx.font = `bold ${fontPx}px Arial`;
    ctx.textBaseline = "top";

    for (const e of img.elements ?? []) {
      if (typeof e.line_height_pct !== "number") continue;
      const [x0, y0] = e.bbox;
      const col = ROLE_COLOR[e.role] ?? "#ffffff";
      const px = (x0 / 100) * W, py = (y0 / 100) * H;
      const capPx = (e.line_height_pct / 100) * H;      // the recorded cap-height, in pixels
      const cx = Math.max(lw * 3, px - Math.round(W / 40)); // caliper sits just left of the text

      // faint text bbox for context
      const [, , x1, y1] = e.bbox;
      ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = lw;
      ctx.strokeRect(px, py, ((x1 - x0) / 100) * W, ((y1 - y0) / 100) * H);
      ctx.globalAlpha = 1;

      // caliper: vertical bar from py to py+capPx, with tick caps
      ctx.strokeStyle = col; ctx.lineWidth = lw * 2;
      ctx.beginPath(); ctx.moveTo(cx, py); ctx.lineTo(cx, py + capPx); ctx.stroke();
      const cap = Math.round(W / 90);
      ctx.beginPath();
      ctx.moveTo(cx - cap, py); ctx.lineTo(cx + cap, py);
      ctx.moveTo(cx - cap, py + capPx); ctx.lineTo(cx + cap, py + capPx);
      ctx.stroke();

      // label
      const label = `${e.role} ${e.line_height_pct}%`;
      const tw = ctx.measureText(label).width;
      const ly = py + capPx / 2 - fontPx / 2;
      ctx.fillStyle = col; ctx.fillRect(cx + cap + 3, ly - 2, tw + 8, fontPx + 4);
      ctx.fillStyle = "#000"; ctx.fillText(label, cx + cap + 7, ly);
    }

    const outPath = path.join(OUT, img.file.replace(/\.[a-z]+$/i, "") + "_cap.png");
    fs.writeFileSync(outPath, await canvas.encode("png"));
    count++;
    console.log(`${img.file}: ${W}x${H} · ${(img.elements ?? []).length} elements -> ${path.basename(outPath)}`);
  }
  console.log(`\n${count} cap-height caliper overlays → benchmark/capheight-overlays/`);
  console.log("→ Handoff: Andre eyeballs each — does one line of the real letters equal the caliper bar? Flag mismatches.");
})();
