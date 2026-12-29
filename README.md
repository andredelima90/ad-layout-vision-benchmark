# Ad Layout Vision Benchmark

[Open the interactive report](https://andredelima90.github.io/ad-layout-vision-benchmark/)

**Historical study · July 2026 · 34 configurations · 24 ads · 5 repeats per ad**

**Claude Opus 4.7 led overall (86.8/100).** Gemini 3.6 Flash had the highest mean perception score (88.1) at 39% lower cost per valid analysis than Opus 4.7. Claude Opus 5 with high reasoning ranked seventh overall but led typography decisions (84.5%).

| Rank | Model | Score | Perception | Typography | P50 | USD / valid analysis |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | Claude Opus 4.7 | **86.8** | 84.5 | 81.8% | 18.0 s | $0.0424 |
| 2 | Claude Opus 4.8 | 85.4 | 79.3 | 83.6% | 16.3 s | $0.0428 |
| 3 | Gemini 3.6 Flash · no reasoning flag | 84.9 | **88.1** | 77.3% | 17.5 s | $0.0257 |
| 4 | Claude Sonnet 5 | 84.0 | 79.0 | 81.8% | 13.0 s | $0.0179 |
| 5 | Claude Fable 5 | 84.0 | 86.1 | 78.2% | 24.4 s | $0.1211 |

[Full ranking and confidence intervals](results.md) · [Aggregate data](july-2026.json) · [Run a new experiment](#reproduce-the-original-study)

## What changed the decision?

Asking for a measurement before applying a typography rule improved accuracy over direct judgment in **11 of 16** configurations with the same v2 protocol. Opus 5 (high) went from 55.5% to 84.5%. Gemini 3.6 Flash without a reasoning flag went from 70.0% to 60.0%, then reached 77.3% when the measurement instruction specified the whole line. The ranking uses that revised instruction for four Gemini configurations.

Only 16 configurations completed the eight-ad typography test. The other 18 appear separately. Thresholds were developed on those eight ads. A held-out sample would be needed to estimate performance on new campaigns.

Perception had no clear single winner. At 95% confidence, the image-level bootstrap could not distinguish Gemini 3.6 Flash without a reasoning flag from Opus 4.7, Fable 5 or Gemini 3.6 Flash with high reasoning. The study closed July 18 with an addendum July 27. Results and costs apply to those runs only.

## Reproduce the original study

[Open the report](https://andredelima90.github.io/ad-layout-vision-benchmark/) · [Compare models](https://andredelima90.github.io/ad-layout-vision-benchmark/#explorer) · [Browse all 24 ads](https://andredelima90.github.io/ad-layout-vision-benchmark/#images) · [Source index](https://andredelima90.github.io/ad-layout-vision-benchmark/#code)

The July inputs are [original ads](inputs/), with [bounding boxes](benchmark/overlays/), [cap-height overlays](benchmark/capheight-overlays/) and [reference labels](benchmark/truth/). Each column below shows the same ad at three stages.

| View | Ad 1 | Ad 6 | Ad 18 | Ad 20 |
| --- | --- | --- | --- | --- |
| Original | ![](inputs/1.jpeg) | ![](inputs/6.png) | ![](inputs/18.png) | ![](inputs/20.png) |
| Boxes | ![](benchmark/overlays/1_overlay.png) | ![](benchmark/overlays/6_overlay.png) | ![](benchmark/overlays/18_overlay.png) | ![](benchmark/overlays/20_overlay.png) |
| Letter height | ![](benchmark/capheight-overlays/1_cap.png) | ![](benchmark/capheight-overlays/6_cap.png) | ![](benchmark/capheight-overlays/18_cap.png) | ![](benchmark/capheight-overlays/20_cap.png) |

### Offline verification

The public entry points are `index.html` for the historical report and `demo.html` for the synthetic example. The historical inputs and analysis live in `inputs/`, `prompts/` and `benchmark/`. The site sources live in `src/`, fictional ads in `samples/`, and offline checks in `tests/`.

Download the repository and open `index.html` alongside its folders. With Node.js 24, the following commands recompute aggregate scores and check the assembled site without API access.

```sh
node ranking.cjs
node build.cjs --check
node tests/site.test.cjs
node tests/test.cjs
```

Scores weight perception at 36%, compliance at 22.5%, typography at 31.5% and speed at 10%. The original report shows zero contribution for missing typography. The model explorer displays N/A for those composites. The separate Kimi K2.6 pilot collected only 22 observations and is excluded from the 34-configuration ranking.

### Run the original evaluation

The public edition includes the [perception prompt](benchmark/lib/section1.ts), [generation and decision prompts](prompts/), [runner](benchmark/run-benchmark.ts), [scoring logic](benchmark/score.ts) and [exact configuration IDs](benchmark/results/probe-matrix.json). It omits the unused rendering branch and private request headers. The client can retry calls. Recorded unit prices reflect the historical study.

**Live runs cost money.** Use a fresh checkout, install dependencies with `npm ci` and set `OPENROUTER_API_KEY` in the environment. Confirm endpoint availability and pricing first. Historical model IDs may be unavailable. Test one image and one configuration before expanding coverage.

```sh
npx --no-install tsx benchmark/run-benchmark.ts --smoke --tasks s1
```

For the full first pass, omit the smoke flag. Run decision tests only for the 16 configurations with non-null v2 scores in [the July data](july-2026.json). The example below uses one configuration. Pass comma-separated provider/model__level IDs to expand it. Use the same set for the direct and v2 runs.

```sh
npx --no-install tsx benchmark/run-benchmark.ts --tasks s1,s2a --samples 5
npx --no-install tsx benchmark/calibrate-latency.ts
npx --no-install tsx benchmark/run-decision.ts --configs google/gemini-3.6-flash__none
npx --no-install tsx benchmark/score-decision.ts
npx --no-install tsx benchmark/run-decision.ts --configs google/gemini-3.6-flash__none --prompt prompts/agent_gpt/prompt-generator-1080x1920_Stories.precompose.measure-variant.v2.md --out decision-measure-v2
npx --no-install tsx benchmark/score-decision-measure.ts --dir decision-measure-v2 --out decision-measure-v2-scores.json
npx --no-install tsx benchmark/run-decision.ts --configs google/gemini-3.6-flash__none --prompt prompts/agent_gpt/prompt-generator-1080x1920_Stories.precompose.measure-variant.v2.1.md --out decision-measure-v2.1
npx --no-install tsx benchmark/score-decision-measure.ts --dir decision-measure-v2.1 --out decision-measure-v2.1-scores.json
npx --no-install tsx benchmark/score.ts
```

Use v2.1 only for the four Gemini configurations with v2.1 results. New reports go to `benchmark/results/REPORT.md`. The July report remains a fixed snapshot. Individual historical API responses are excluded, so new calls may differ and historical confidence intervals cannot be independently recomputed from the aggregates.

## Separate teaching example

[Open the synthetic demo](demo.html) for a smaller, offline exercise using fictional offers. The [independent runner](run.cjs) accepts the demo image bundle only. It does not produce July scores.

## Run a new model comparison

This independent test isolates one decision on 12 fictional ads. The offline explorer uses scripted responses. The [runner](run.cjs) sends clean pixels to a vision model and records its answers separately.

1. Open [demo.html](demo.html), go to **Method**, click **Download images.json** and place it beside the runner. Keep this same file for every comparison.
2. Start a vision server that accepts Chat Completions with PNG data URLs at `http://127.0.0.1:1234/v1/chat/completions`. Replace the two example names below with exact model IDs. For another server, set `VISION_URL` to its full HTTPS endpoint and optionally set `VISION_KEY` in your environment. A remote run sends the ads and prompts to that provider and may incur charges.
3. Use Node.js 24. The plan validates image dimensions and counts requests offline. Only **run** calls the endpoint.

```sh
node tests/run.test.cjs
node run.cjs plan images.json 3 model-a model-b
node run.cjs run images.json 3 model-a model-b
node run.cjs report observations-REPLACE_WITH_TIMESTAMP.json
```

Each model receives 12 ads × 3 repeats × 2 independent requests, or 72 calls. The direct request asks for an action. The measurement request receives no threshold and returns text and a box. Code applies the 36 px rule. Requests are sequential, rotate model order and use server defaults with a 120 s timeout and no retries. Record the server version, model revision, decoding and reasoning settings separately.

The table sorts by correct rule decisions out of all scheduled pairs. Compare direct hits on the same denominator. Invalid fields earn no hit. Paired counts require both decisions. MAE and IoU use valid boxes only. P50 measures the combined elapsed time of both requests. Inspect the local log for transport errors before interpreting rankings. It contains prompt text, PNG hashes, model identifiers, raw answers and usage when supplied. Check provider billing separately. Partial logs cannot be ranked. Replaying a log uses the current reference and evaluator, so keep the same repository revision. Repeated calls on one ad do not add independent images.
