# Ad Layout Vision Benchmark

**July 2026 · 34 configurations · 24 ads · 5 repeats per ad**

**Claude Opus 4.7 led overall (86.8/100).** Gemini 3.6 Flash had the highest mean perception score (88.1) at 39% lower cost per valid analysis than Opus 4.7. Claude Opus 5 with high reasoning ranked seventh overall but led typography decisions (84.5%).

| Rank | Model | Score | Perception | Typography | P50 | USD / valid analysis |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | Claude Opus 4.7 | **86.8** | 84.5 | 81.8% | 18.0 s | $0.0424 |
| 2 | Claude Opus 4.8 | 85.4 | 79.3 | 83.6% | 16.3 s | $0.0428 |
| 3 | Gemini 3.6 Flash · no reasoning flag | 84.9 | **88.1** | 77.3% | 17.5 s | $0.0257 |
| 4 | Claude Sonnet 5 | 84.0 | 79.0 | 81.8% | 13.0 s | $0.0179 |
| 5 | Claude Fable 5 | 84.0 | 86.1 | 78.2% | 24.4 s | $0.1211 |

[Full ranking and confidence intervals](results.md) · [Aggregate data](july-2026.json) · [Run a new experiment](#run-a-new-model-comparison)

## What changed the decision?

Asking for a measurement before applying a typography rule improved accuracy over direct judgment in **11 of 16** configurations with the same v2 protocol. Opus 5 (high) went from 55.5% to 84.5%. Gemini 3.6 Flash without a reasoning flag went from 70.0% to 60.0%, then reached 77.3% when the measurement instruction specified the whole line. The ranking uses that revised instruction for four Gemini configurations.

Only 16 configurations completed the eight-ad typography test. The other 18 appear separately. Thresholds were developed on those eight ads. A held-out sample would be needed to estimate performance on new campaigns.

Perception had no clear single winner. At 95% confidence, the image-level bootstrap could not distinguish Gemini 3.6 Flash without a reasoning flag from Opus 4.7, Fable 5 or Gemini 3.6 Flash with high reasoning. The study closed July 18 with an addendum July 27. Results and costs apply to those runs only.

## Recompute the July ranking

With Node.js 24, run `node ranking.cjs` offline. It recomputes the weighted score from each aggregate row and checks the published totals. The weights are 36% perception, 22.5% compliance, 31.5% typography and 10% speed. The original images, prompts and individual responses are excluded, so the raw July calls and bootstrap cannot be reproduced here.

## Independent experiment · 12 original ads

![Three original synthetic ads with reference heights and actions for a fictional 36 px minimum](preview.svg)

The interactive explorer uses fictional Atlas and Lumen responses to show how the evaluator works. The runner below accepts real vision endpoints. Its task and scores are separate from July's ranking.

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

## Run a new model comparison

This independent test isolates one decision on 12 original ads. It cannot reconstruct July's broader layout scores. The offline explorer uses scripted responses. The [runner](run.cjs) sends clean pixels to a vision model and records its answers separately.

1. Open [index.html](index.html), go to **Method**, click **Download images.json** and place it beside the runner. Keep this same file for every comparison.
2. Start a vision server that accepts Chat Completions with PNG data URLs at `http://127.0.0.1:1234/v1/chat/completions`. Replace the two example names below with exact model IDs. For another server, set `VISION_URL` to its full HTTPS endpoint and optionally set `VISION_KEY` in your environment. A remote run sends the ads and prompts to that provider and may incur charges.
3. Use Node.js 24. The plan validates image dimensions and counts requests offline. Only **run** calls the endpoint.

```sh
node run.test.cjs
node run.cjs plan images.json 3 model-a model-b
node run.cjs run images.json 3 model-a model-b
node run.cjs report observations-REPLACE_WITH_TIMESTAMP.json
```

Each model receives 12 ads × 3 repeats × 2 independent requests, or 72 calls. The direct request asks for an action. The measurement request receives no threshold and returns text and a box. Code applies the 36 px rule. Requests are sequential, rotate model order and use server defaults with a 120 s timeout and no retries. Record the server version, model revision, decoding and reasoning settings separately.

The table sorts by correct rule decisions out of all scheduled pairs. Compare direct hits on the same denominator. Invalid fields earn no hit. Paired counts require both decisions. MAE and IoU use valid boxes only. P50 measures the combined elapsed time of both requests. Inspect the local log for transport errors before interpreting rankings. It contains prompt text, PNG hashes, model identifiers, raw answers and usage when supplied. Check provider billing separately. Partial logs cannot be ranked. Replaying a log uses the current reference and evaluator, so keep the same repository revision. Repeated calls on one ad do not add independent images.
