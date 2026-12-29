# Ad layout vision results · July 2026

## Full coverage

| Model | Setting | Score | Perception [95% CI] | Compliance | Direct | Rule v2 | Rule v2.1 | P50 (s) | USD / valid analysis |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| claude-opus-4.7 | default | 86.8 | 84.5 [79.1–89.6] | 98.6 | 57.3 | 81.8 | — | 18.0 | 0.0424 |
| claude-opus-4.8 | default | 85.4 | 79.3 [72.5–85.7] | 96.8 | 62.7 | 83.6 | — | 16.3 | 0.0428 |
| gemini-3.6-flash | none | 84.9 | 88.1 [84.3–91.5] | 90.5 | 70.0 | 60.0 | 77.3 | 17.5 | 0.0257 |
| claude-sonnet-5 | default | 84.0 | 79.0 [73.1–84.5] | 90.6 | 62.7 | 81.8 | — | 13.0 | 0.0179 |
| claude-fable-5 | default | 84.0 | 86.1 [81.4–90.6] | 94.3 | 66.4 | 78.2 | — | 24.4 | 0.1211 |
| claude-opus-4.8 | high | 83.8 | 80.9 [75.1–86.5] | 97.1 | 61.8 | 77.3 | — | 17.5 | 0.0443 |
| claude-opus-5 | high | 83.2 | 83.2 [78.3–87.7] | 94.9 | 55.5 | 84.5 | — | 33.6 | 0.0621 |
| claude-opus-5 | default | 83.0 | 82.1 [76.9–87] | 94.8 | 60.9 | 82.7 | — | 29.6 | 0.0611 |
| gpt-5.6-terra | default | 82.7 | 75.9 [70.6–80.7] | 93.5 | 64.5 | 80.9 | — | 15.7 | 0.0293 |
| gemini-3.6-flash | high | 80.4 | 85.3 [78–91.1] | 88.5 | 70.9 | 57.3 | 69.1 | 19.8 | 0.0352 |
| gemini-3.5-flash | high | 80.2 | 84.7 [80.5–88.4] | 89.9 | 68.2 | 60.0 | 70.0 | 23.0 | 0.0351 |
| grok-4.5 | high | 80.1 | 77.1 [70.7–82.8] | 88.2 | 66.4 | 72.7 | — | 12.1 | 0.0138 |
| gemini-3.5-flash | none | 76.1 | 65.9 [58.3–73.7] | 87.6 | 64.5 | 60.0 | 71.8 | 7.6 | 0.0117 |
| kimi-k3 | default | 75.3 | 82.3 [77.6–86.5] | 89.8 | 62.7 | 80.9 | — | 105.2 | 0.0628 |
| minimax-m3 | medium | 73.5 | 76.1 [71–80.9] | 89.9 | 70.9 | 61.8 | — | 27.8 | 0.0028 |
| qwen3.7-plus | default | 71.7 | 78.7 [73.1–84.1] | 89.4 | 64.5 | 72.7 | — | 58.5 | 0.0039 |

The July 18 study and July 27 addendum cover 34 configurations on 24 ads with five repeats each. Only 16 completed typography testing on eight ads with five repeats. An incomplete pilot is excluded.

Scores use 36% perception, 22.5% instruction compliance, 31.5% typography accuracy and 10% speed. Speed falls linearly from 100 at 10 seconds to zero at 60 seconds, clipped at both ends. P50 is median latency. Cost covers valid first-stage analyses only.

Direct asks for a judgment. Rule v2 asks for a measurement before applying a threshold. It improved accuracy in 11 of 16 configurations. Four Gemini configurations also used a revised whole-line measurement instruction (v2.1). The composite uses v2.1 where available, otherwise v2. These prompt differences limit cross-model comparisons.

A dash means untested. The original scoring assigned zero weight contribution to missing typography results. We omit those composite scores from the tables and sort the remaining 18 by perception. The setting “none” means no explicit reasoning parameter was sent.

Perception intervals use image-level bootstrap resampling. The paired differences between Gemini 3.6 Flash (none) and Opus 4.7, Fable 5 and Gemini 3.6 Flash (high) included zero at 95% confidence. The eight typography images also informed threshold selection. No independent holdout or final render was evaluated.

## Partial coverage

| Model | Setting | Score | Perception [95% CI] | Compliance | Direct | Rule v2 | Rule v2.1 | P50 (s) | USD / valid analysis |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gemini-3.6-flash | low | — | 84.1 [79.1–88.6] | 89.9 | — | — | — | 6.2 | 0.0116 |
| gpt-5.6-sol-pro | default | — | 81.1 [75.5–86.3] | 98.6 | — | — | — | 86.1 | 0.3196 |
| gpt-5.6-sol | default | — | 79.7 [74.6–84.5] | 98.7 | — | — | — | 39.8 | 0.0832 |
| gemini-3-flash-preview | high | — | 79.7 [73.2–85.5] | 86.4 | — | — | — | 20.3 | 0.0091 |
| gpt-5.5 | none | — | 78.2 [74.1–82.3] | 93.9 | — | — | — | 59.0 | 0.1089 |
| gemini-3.1-pro-preview | default | — | 77.7 [71.3–83.5] | 84.3 | — | — | — | 27.7 | 0.0493 |
| grok-4.5 | minimal | — | 75.5 [68.7–81.9] | 90.2 | — | — | — | 13.7 | 0.0105 |
| grok-4.5 | none | — | 75.2 [68.7–81.4] | 88.0 | — | — | — | 14.2 | 0.0117 |
| minimax-m3 | high | — | 75.0 [68.8–80.8] | 88.3 | — | — | — | 29.8 | 0.0031 |
| gpt-5.6-terra-pro | default | — | 74.9 [70.1–79.5] | 93.9 | — | — | — | 54.0 | 0.1246 |
| minimax-m3 | minimal | — | 73.1 [67.5–78.4] | 88.3 | — | — | — | 30.4 | 0.0029 |
| minimax-m3 | none | — | 71.3 [64.2–77.8] | 86.2 | — | — | — | 17.9 | 0.0031 |
| gpt-5.5 | high | — | 70.7 [61.8–78.1] | 82.0 | — | — | — | 101.5 | 0.1955 |
| gpt-5.6-luna | default | — | 67.4 [60.8–73.9] | 90.5 | — | — | — | 17.1 | 0.0137 |
| gemini-3.5-flash | low | — | 63.4 [56–70.9] | 89.1 | — | — | — | 7.7 | 0.0124 |
| gpt-5.6-luna-pro | default | — | 62.5 [57.1–67.9] | 88.8 | — | — | — | 40.6 | 0.0594 |
| gemini-3-flash-preview | none | — | 61.6 [52–70.8] | 86.5 | — | — | — | 7.7 | 0.0030 |
| gemini-3-flash-preview | low | — | 58.7 [49.9–67.2] | 85.2 | — | — | — | 7.5 | 0.0031 |

Run `node ranking.cjs` to recompute scores from [published aggregates](july-2026.json). The [24 source ads](inputs/) are included. Individual historical API responses are withheld. The [independent experiment](README.md#run-a-new-model-comparison) uses different inputs and metrics.
