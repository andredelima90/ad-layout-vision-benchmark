# Ad Layout Vision Benchmark

**Historical benchmark · July 2026**

The original study examined how vision models interpreted ad layouts and made typography decisions. The findings apply only to the model versions, settings and prices tested in July 2026. They do not establish how current models compare.

![Three original synthetic ads with reference heights and actions for a fictional 36 px minimum](preview.svg)

**Independent demo v1 · Synthetic data.** The ads, fictional profiles, responses, timings and costs in this repository were created for this exercise. The historical study's assets, scores and rankings remain private.

## Try the example

Download [index.html](index.html) and open it locally in a modern browser. The single file contains the application and fixtures. It runs offline with no API key, install or server.

1. Start with **A2 · Atlas · Run 1**. At 360 px wide, the real offer height is 35.28 px. The simulated prediction is 37.08 px. An error of just 1.80 px crosses the 36 px threshold and changes the action.
2. Switch to **B3**. The offer is exactly 36 px tall. The direct recommendation correctly keeps it, while a prediction of 35.64 px triggers an unnecessary enlargement.
3. Toggle each box, try another run, then select **Response issues** in the trial log. Inspect the missing measurement and malformed response. Export all 72 rows or inspect the [included CSV](synthetic-trials.csv).

## What I wanted to learn

When an assistant recommends the wrong edit, did it misread the offer, mismeasure its size, or choose the wrong action? As a contributor to the original evaluation, I worked on criteria for assessing model outputs and reviewing failure cases. In this independent implementation I separate the reference, the reported measurement and the direct recommendation so each decision can be inspected.

A direct answer and a measured answer can disagree. Agreement alone cannot prove the model's reasoning or identify a causal mechanism.

## Experimental design

Three fictional campaigns cover an outdoor landscape, a ceramic product and a record sleeve. Within each family only the outlined offer changes size. The [source generator](src/art.js) reads the text and bounds from the nested offer SVG. The glyph outlines make the reference height independent of installed fonts.

| Case suffix | Source height at 1000 px | Height at 360 px | Reference action |
| --- | ---: | ---: | --- |
| 1 | 80 | 28.80 px | Enlarge |
| 2 | 98 | 35.28 px | Enlarge |
| 3 | 100 | 36.00 px | Keep |
| 4 | 120 | 43.20 px | Keep |

The square fits the width of a 360 × 640 slot without cropping. This fictional brief sets a 36 px minimum for the offer. The rule compares unrounded heights. The experiment isolates typography and does not render or score a final vertical layout.

```mermaid
flowchart TD
  A[Original SVG] --> B[Offer bounds and text]
  B --> C[Reference action]
  D[Simulated response] --> E[Direct answer]
  D --> F[Predicted box]
  F --> G[Height rule]
  C --> H[Paired decisions]
  E --> H
  G --> H
  B --> I[Reading and geometry errors]
  F --> I
  D --> I
```

## Synthetic results · Demo v1

Twelve ads × two fictional profiles × three scripted runs produce 72 trials. Each profile has 35 paired decisions. The table describes fixture behavior only.

| Simulated profile | Direct correct | Measured correct | Exact offer | Height MAE | Mean box IoU | Simulated spend | Simulated P50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Atlas | 28/35 | 28/35 | 32/35 | 1.34 px | 0.838 | $0.1152 | 635.5 ms |
| Lumen | 29/35 | 28/35 | 33/36 | 1.23 px | 0.822 | $0.2592 | 1126 ms |

- **Coverage.** One malformed response and one missing box leave 70 paired decisions. A valid reading still counts when the measurement is missing. Untested configurations display N/A.
- **Reading and geometry.** Exact match trims surrounding whitespace. Height MAE averages absolute pixel errors at target width. Box IoU divides intersection area by union area in the source frame. Each uses available valid fields.
- **Decisions.** Both routes are evaluated on the same rows with usable direct answers and boxes. The deterministic rule sees only the reported height. The reference uses the original height.
- **Cost and timing.** Spend sums all attempts, including failures. P50 is median response time. The CSV stores source heights in 1000-unit coordinates, absolute errors in target pixels, duration in milliseconds and spend in USD.

## Reproduce or extend

Use Node.js 24 LTS in this directory. Only built-in modules are required.

```sh
node test.cjs
node build.cjs --check
```

The tests check the [reference data](reference.json), single-variable controls, boundary decisions, malformed outputs, paired denominators, timing and spend. The second command compares the generated files with their sources. After editing the sources, run `node build.cjs` to regenerate the local HTML, SVGs, CSV and reference file.

A minimal scoring example for [A2](samples/A2.svg) follows.

```js
const { cases } = require('./src/art.js');
const { score } = require('./src/benchmark.js');
const ad = cases.find(c => c.id === 'A2');
const response = '{"text":"25%","box":[88,360,300,103],"direct":"Keep"}';
console.log(score(ad.truth, response));
```

### Proposed future study

Export only the clean PNGs with **Save PNG**. Exclude SVG markup, references and overlays from model inputs. A new independently written task for that study follows.

> Using only the supplied square image, read the large percentage offer, excluding the word OFF. Return its tight box as [left, top, width, height] in a 1000 × 1000 frame. At 360 px wide the digits must be at least 36 px tall. Recommend Keep or Enlarge. Respond with a JSON object containing text, box and direct.

Record the date, model ID and version, provider, reasoning settings, prompt revision, retries, actual charges, elapsed time and failures. Use matched images and repeat counts. Keep new observations in a separate dataset. The small scripted sample cannot estimate real model performance, confidence calibration or the effect of reasoning effort.
