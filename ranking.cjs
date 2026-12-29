'use strict';
const assert=require('node:assert/strict');
const data=require('./july-2026.json');
const decision=r=>r.v21??r.v2;
const complete=data.filter(r=>decision(r)!=null);
const partial=data.filter(r=>decision(r)==null);
const latency=r=>Math.max(0,Math.min(100,(60000-r.p50ms)/500));
const total=r=>.36*r.perception+.225*r.compliance+.315*(decision(r)??0)+.1*latency(r);
assert.equal(new Set(data.map(r=>r.model+' '+r.setting)).size,34);
assert.equal(data.length,34);
assert.equal(complete.length,16);
assert.equal(complete.filter(r=>r.v2>r.direct).length,11);
assert.equal(data.filter(r=>r.leadingGroup).length,4);
for(const row of data){
  assert.ok(Math.abs(latency(row)-row.latencyScore)<.001);
  assert.ok(Math.abs(total(row)-row.score)<.001,row.model);
}
complete.sort((a,b)=>total(b)-total(a));
partial.sort((a,b)=>b.perception-a.perception);
const fmt=x=>x==null?'—':x.toFixed(1);
const header=['Model','Setting','Score','Perception [95% CI]','Compliance','Direct','Rule v2','Rule v2.1','P50 (s)','USD / valid analysis'];
function cells(r){
  return [r.model.split('/')[1],r.setting,decision(r)==null?'—':fmt(total(r)),
    fmt(r.perception)+' ['+r.ci95.join('–')+']',fmt(r.compliance),fmt(r.direct),fmt(r.v2),fmt(r.v21),
    fmt(r.p50ms/1000),r.usdPerValidAnalysis.toFixed(4)];
}
const md=rows=>[header,header.map(()=> '---'),...rows.map(cells)].map(row=>'| '+row.join(' | ')+' |').join('\n');
function table(rows){
  const tr=(row,tag)=>'<tr>'+row.map(v=>'<'+tag+'>'+v+'</'+tag+'>').join('')+'</tr>';
  return '<div class="scroll" tabindex="0"><table><thead>'+tr(header,'th')+'</thead><tbody>'+
    rows.map(r=>tr(cells(r),'td')).join('')+'</tbody></table></div>';
}
const notes=[
  'The July 18 study and July 27 addendum cover 34 configurations on 24 ads with five repeats each. Only 16 completed typography testing on eight ads with five repeats. An incomplete pilot is excluded.',
  'Scores use 36% perception, 22.5% instruction compliance, 31.5% typography accuracy and 10% speed. Speed falls linearly from 100 at 10 seconds to zero at 60 seconds, clipped at both ends. P50 is median latency. Cost covers valid first-stage analyses only.',
  'Direct asks for a judgment. Rule v2 asks for a measurement before applying a threshold. It improved accuracy in 11 of 16 configurations. Four Gemini configurations also used a revised whole-line measurement instruction (v2.1). The composite uses v2.1 where available, otherwise v2. These prompt differences limit cross-model comparisons.',
  'A dash means untested. The original scoring assigned zero weight contribution to missing typography results. We omit those composite scores from the tables and sort the remaining 18 by perception. The setting “none” means no explicit reasoning parameter was sent.',
  'Perception intervals use image-level bootstrap resampling. The paired differences between Gemini 3.6 Flash (none) and Opus 4.7, Fable 5 and Gemini 3.6 Flash (high) included zero at 95% confidence. The eight typography images also informed threshold selection. No independent holdout or final render was evaluated.'
];
const markdown=['# Ad layout vision results · July 2026','## Full coverage',md(complete),...notes,'## Partial coverage',md(partial),
  'Run `node ranking.cjs` to recompute scores from [published aggregates](july-2026.json). The [24 source ads](inputs/) are included. Individual historical API responses are withheld. The [independent experiment](README.md#run-a-new-model-comparison) uses different inputs and metrics.'].join('\n\n');
const html=table(complete)+'<details><summary>18 additional configurations · perception only ranking</summary>'+table(partial)+'</details><details><summary>Scoring and study limits</summary>'+notes.map(p=>'<p>'+p+'</p>').join('')+'</details>';
if(require.main===module) console.log(markdown);
module.exports={html,markdown};
