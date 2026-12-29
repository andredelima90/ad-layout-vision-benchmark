'use strict';
const Art = require('../src/art.js');
const B = require('../src/benchmark.js');
const read = f=>require('node:fs').readFileSync(f,'utf8').replace(/\r\n/g,'\n');
let checks=0;
function check(condition, label) {
  if(!condition) throw Error(label);
  checks++;
}
const same = (a,b)=>JSON.stringify(a)===JSON.stringify(b);
const {cases}=Art;
check(cases.length===12 && new Set(cases.map(c=>c.id)).size===12,'unique cases');
const refs=JSON.parse(read('reference.json'));
for(const [i,c] of cases.entries()) {
  const source=read('samples/'+c.id+'.svg');
  const {text,box}=Art.read(source);
  check(text===refs[i].text && same(box,refs[i].box) && refs[i].id===c.id,'reference '+c.id);
  check(box[3]===[80,98,100,120][i%4],'height '+c.id);
  check(B.decide(box[3])===(i%4<2?'Enlarge':'Keep'),'threshold '+c.id);
  const base=cases[i-i%4].svg;
  const mask=s=>s.replace(/(data-role="offer"[^>]+?)width="\d+" height="\d+"/,'$1');
  check(mask(base)===mask(c.svg),'one changing region '+c.id);
}
const truth=cases[2].truth;
const perfect={...truth,direct:'Keep'};
const perfectScore=B.score(truth,JSON.stringify(perfect));
check(perfectScore.iou===1 && perfectScore.ocrOK && perfectScore.error===0 && perfectScore.ruleOK,'perfect response');
check(B.decide(99.99)==='Enlarge' && B.decide(100)==='Keep' && B.decide(100.01)==='Keep','no rounding');
for(const h of [null,undefined,NaN,-1,0,'100',Infinity,1001]) check(B.decide(h)===null,'invalid height');
for(const raw of ['bad','null','[]','0','"abc"']) check(B.score(truth,raw).issue==='Invalid response','invalid JSON or object');
for(const box of [undefined,null,{},[1,2,3],[1,1,0,3],[1,1,2,-1],[1,1,2,'100'],[-1,0,5,5],[990,10,11,33],[1,990,5,12]]) {
  const r=B.score(truth,JSON.stringify({...perfect,box}));
  check(r.issue && r.directOK && r.ocrOK && r.ruleOK===null && r.iou===null,'missing or invalid box');
}
const rows=B.evaluate(cases);
check(rows.length===72 && same(rows,B.evaluate(cases)),'deterministic repeats');
check(new Set(rows.map(r=>[r.id,r.profile,r.run].join('/'))).size===72,'unique trial keys');
const all=B.summarize(rows);
check(all.complete===70 && all.paired===70 && all.ocrN===71 && all.boxN===70,'coverage');
check(B.summarize([]).direct===null && B.summarize([]).p50===null && B.summarize([]).cost===null,'untested');
check(rows[1].error===1.8 && !rows[1].ruleOK && !rows[1].directOK,'A2 cutoff crossing');
check(rows[6].directOK && rows[6].ruleOK===false,'B3 only measured route misses');
check(rows.some(r=>r.ruleOK && r.directOK===false),'direct miss');
check(B.summarize(rows.filter(r=>r.issue)).cost>0,'failures billed');
check(B.csv(rows).split('\n').length===73 && B.csv(rows).includes('"N/A"'),'export');
for (const [i,p] of B.profiles.entries()) {
  const stats=B.summarize(rows.filter(r=>r.profile===p));
  check(stats.paired===35 && Math.round(stats.direct*35)===[28,29][i] && stats.rule===0.8,'paired accuracy');
  check(stats.p50===[635.5,1126][i] && Math.round(stats.cost*10000)===[1152,2592][i],'simulated telemetry');
}
console.log(checks+' checks passed');
