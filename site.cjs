'use strict';
const fs=require('node:fs'), assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const data=require('./july-2026.json'), perception=require('./benchmark/perception.json');
const ads=require('./benchmark/truth/truth.json').images;
const repo='https://github.com/andredelima90/ad-layout-vision-benchmark/blob/main/';
const score=r=>r.v21??r.v2;
const fmt=n=>n==null?'—':n.toFixed(1);
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
assert.equal(new Set(ads.map(a=>a.file)).size,24);
assert.equal(new Set(data.map(r=>r.model)).size,20);
const images=ads.map(a=>{
 const id=a.file.split('.')[0];
 const files=['inputs/'+a.file,'benchmark/overlays/'+id+'_overlay.png','benchmark/capheight-overlays/'+id+'_cap.png'];
 for(const f of files)assert(fs.statSync(f).size>5000);
 return {id,files,layout:a.layout,language:a.language};
});
const thumb=(a,i)=>`<button class="shot" data-image="${i}" aria-label="Inspect ad ${a.id}"><img loading="lazy" src="${a.files[0]}" alt="Ad ${a.id}, ${esc(a.layout)}"><span>${a.id.padStart(2,'0')}</span></button>`;
const strip='<div class="film">'+[0,1,5,7,9,14,17,19,21,23].map(i=>thumb(images[i],i)).join('')+'</div>';
const metrics={overall:'Overall',perception:'Perception',compliance:'Compliance',decision:'Typography',layout:'Layout',ocr:'OCR',geometry:'Geometry',edge:'Edge contact',subject:'Subject count',p50:'Latency (s)',usd:'Cost (USD)'};
const names={anthropic:'Anthropic',google:'Google',openai:'OpenAI','x-ai':'xAI',moonshotai:'Moonshot',minimax:'MiniMax',qwen:'Qwen'};
const matrix=data.map((r,i)=>{
 const p=perception.find(x=>x.model===r.model&&x.setting===r.setting);
 assert.equal(p.n,120);
 return {...p,...r,overall:score(r)==null?null:r.score,decision:score(r),p50:r.p50ms/1000,usd:r.usdPerValidAnalysis,provider:names[r.model.split('/')[0]],id:i};
});
const pilot=perception.find(r=>r.n<120);
const files={
 'Perception and compliance':['benchmark/run-benchmark.ts','benchmark/lib/section1.ts','benchmark/lib/bench-client.ts','benchmark/score.ts','benchmark/calibrate-latency.ts','prompts/agent/prompt-generator-160x600.md'],
 'Typography':['benchmark/run-decision.ts','benchmark/lib/parse-decision.ts','src/lib/precompose.ts','benchmark/score-decision.ts','benchmark/score-decision-measure.ts',...fs.readdirSync('prompts/agent_gpt').filter(f=>f.endsWith('.md')).map(f=>'prompts/agent_gpt/'+f)],
 'Reference and results':['benchmark/truth/truth.json','benchmark/truth/decision-truth.json','benchmark/truth/canvas-dims.json','benchmark/make-overlays.ts','benchmark/make-capheight-overlays.ts','benchmark/results/probe-matrix.json','july-2026.json','benchmark/perception.json','ranking.cjs','results.md','README.md']
};
const code=Object.entries(files).map(([title,paths])=>'<h3>'+title+'</h3>'+paths.map(f=>{
 assert(fs.existsSync(f),f);
 return '<a class="source" href="'+repo+f+'">'+f+' ↗</a>';
}).join('')).join('');
const explorer=`<section class="study" data-tab-panel="explorer">
<p class="mono eyebrow">July 2026 · 20 models · 34 configurations</p>
<h1>Model explorer</h1>
<p>Compare 24 ads across five runs per configuration. Select a model to inspect its scores. Only 16 configurations completed typography testing.</p>
${strip}
<div class="tools"><label>Sort by <select id="metric">${Object.entries(metrics).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
<label>Provider <select id="vendor"><option value="">All providers</option>${Object.values(names).map(v=>'<option>'+v+'</option>').join('')}</select></label>
<span id="shown" aria-live="polite"></span></div>
<div class="gridview"><div id="boards"></div><aside id="profile" aria-live="polite"></aside></div>
<h3>Incomplete pilot · ${pilot.model} · ${pilot.setting}</h3>
<p>${pilot.n} of 120 observations. Perception ${fmt(pilot.perception)}, compliance ${fmt(pilot.compliance)}. Excluded from the ranking.</p></section>
<section class="study" data-tab-panel="images"><p class="mono eyebrow">Reference set · 24 original ads</p><h1>Image gallery</h1>
<p>Open an ad to compare the original, bounding boxes and cap heights. The ads retain their original languages. Their marketing claims are study material.</p>
<div class="gallery">${images.map(thumb).join('')}</div></section>
<section class="study" data-tab-panel="code"><p class="mono eyebrow">July 2026 · Source files</p><h1>Code and prompts</h1>
<p><a href="${repo}README.md">Reproduction guide ↗</a> · <a href="${repo.replace('/blob/main/','/archive/refs/heads/main.zip')}">Download project ZIP ↓</a></p>
${code}</section>
<dialog id="light"><div class="tools"><b id="imName"></b><button id="closeAd">Close ×</button></div>
<img id="large" alt="Selected benchmark image">
<div class="tools"><button id="prevAd" aria-label="Previous ad">←</button><select id="layer" aria-label="Image layer"><option>Original</option><option>Bounding boxes</option><option>Cap height</option></select><button id="nextAd" aria-label="Next ad">→</button><a id="full" target="_blank" rel="noopener">Full size ↗</a></div></dialog>`;
const tabs=['explorer','images','code'].map((id,i)=>'<button class="tab-btn" role="tab" data-tab="'+id+'" aria-selected="false">'+['Models','Images','Code'][i]+'</button>').join('');
const js='(()=>{const matrix='+JSON.stringify(matrix)+',images='+JSON.stringify(images)+',metrics='+JSON.stringify(metrics)+';\n'+read('src/explorer.js')+'\n})();';
const page=read('benchmark/research.html')
 .replace('</style>',()=>read('src/explorer.css')+read('src/portfolio.css')+'</style>')
 .replace(/(<button class="tab-btn".+?data-tab="verdict".+?<\/button>)/,'$1'+tabs)
 .replace(/<header class="topbar">[\s\S]*?<nav class="tabs"([^>]*)>([\s\S]*?)<\/nav>\s*<\/div>/,(_,attributes,buttons)=>
   '<header class="topbar"><div class="tb-in">'+
   '<strong class="tb-title">André de Lima · Applied AI engineering</strong>'+
   '<nav class="tabs"'+attributes+'>'+buttons+'</nav>'+
   '<button id="theme" class="tb-btn" aria-label="Toggle theme">Theme</button>'+
   '</div></header>')
 .replace('<main>',()=>'<main>'+explorer)
 .replace('<div class="readouts">',()=>strip+'<div class="readouts">')
 .replace('var _ht=',"window.addEventListener('hashchange',function(){const n=location.hash.slice(1);if(tabBtns.some(b=>b.dataset.tab===n)){activateTab(n);window.scrollTo(0,0);}});var _ht=")
 .replace("activateTab(tabBtns.some","if(_ht==='ranking')_ht='explorer';activateTab(tabBtns.some");
module.exports='<!doctype html>\n<html lang="en" data-lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ad Layout Vision Benchmark · July 2026 · André de Lima</title></head><body>'+page+'<script>'+js+'</script></body></html>';
